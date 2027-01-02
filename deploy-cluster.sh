#!/usr/bin/env bash
# Deploys a "bleeding edge" copy of the Fursuit Designer to a k3s dev cluster set up by DevClusterBuilder
# (devcluster.sh): the app in the "fursuit-designer" namespace, served by the cluster's Traefik at
# https://fursuit.<your dev domain>. It can keep itself up to date: a systemd timer checks main every few minutes and
# rebuilds and redeploys when there's a new commit.
#
#   sudo ./deploy-cluster.sh                     # build this checkout and deploy it
#   sudo ./deploy-cluster.sh auto-update on      # from now on, deploy every new commit on main by itself
#   sudo ./deploy-cluster.sh status
#
# Run ./deploy-cluster.sh help for every option. The app is only static files: there's no database or secret to keep.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$SCRIPT_DIR/$(basename "${BASH_SOURCE[0]}")"
MANIFEST_DIR="$SCRIPT_DIR/deploy/k8s"
NS=fursuit-designer
APP=fursuit-designer
LOCAL_IMAGE=localhost/fursuit-designer   # images built here are imported into k3s under this name
DEVCLUSTER_CONFIG=/etc/devcluster/config.env
UNIT=fursuit-designer-update             # the systemd service and timer of auto-update
UNIT_DIR=/etc/systemd/system
LOCK_FILE=/run/fursuit-designer-deploy.lock
REMOTE=origin

# Settings: from flags, then from the previous deployment (kept in the cluster), then defaults.
HOST=""
IMAGE=""
BUILDER=""
BRANCH=""
EVERY=""
FORCE=0
ASSUME_YES=0

bold() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
info() { printf '    %s\n' "$*"; }
warn() { printf '\033[33mWarning:\033[0m %s\n' "$*" >&2; }
die() { printf '\033[31mError:\033[0m %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Usage: sudo ./deploy-cluster.sh [command] [options]

Deploys the Fursuit Designer to a k3s cluster set up with DevClusterBuilder. Run it on the cluster's server, from a
checkout of the repository.

Commands:
  deploy           Build this checkout as it is (uncommitted changes too) and deploy it (the default).
  update           Fetch the branch (main) and, if its newest commit isn't the one running, build that commit and
                   deploy it. The checkout's own files are left alone. This is what auto-update runs.
  auto-update on   Run update every 10 minutes (or --every), from a systemd timer; the first check starts now.
  auto-update off  Stop checking (what's deployed stays).
  auto-update status
                   Whether it's on, when it checks next, and its last runs.
  status           The pods, the deployed commit, auto-update and the app's health.
  logs             Follow nginx's logs.
  manifests        Print the Kubernetes manifests deploy would apply (no changes; no root needed).
  uninstall        Delete the app and stop auto-update (asks first; -y to skip).
  help             Show this help.

Options (kept for later runs, so they're only needed when changing something):
  --host NAME      Address of the app. Default: fursuit.<domain from devcluster.sh>.
  --branch NAME    The branch update and auto-update follow. Default: main.
  --every TIME     How often auto-update checks: 5m, 10min, 1h... (at least a minute). Default: 10min.
  --builder TOOL   Build with docker, podman or buildah. Default: whichever is installed; if none is, buildah is
                   installed (a small daemonless builder that leaves the network alone).
  --image REF      deploy: deploy this image (from a registry the cluster can pull from) instead of building.
  --force          update: build and deploy even if that commit is already running, or failed before.
  -y, --yes        Don't ask for confirmation.

Auto-update keeps the cluster on the newest commit of the branch: anything else deployed by hand (uncommitted
changes, another branch) is replaced at the next check. Turn it off while trying something else.
EOF
}

# ---------------------------------------------------------------- helpers

need() { command -v "$1" >/dev/null 2>&1 || die "$1 is required. $2"; }
need_root() { [[ $EUID -eq 0 ]] || die "This needs root: run it with sudo."; }

on_k3s_server() { command -v k3s >/dev/null 2>&1 && [[ -d /var/lib/rancher/k3s/server ]]; }

# containerd's ctr, talking to k3s's containerd (never Docker's) in the namespace Kubernetes uses.
k3s_ctr() {
  local sock=/run/k3s/containerd/containerd.sock
  if k3s ctr --help >/dev/null 2>&1; then k3s ctr --address "$sock" -n k8s.io "$@"
  else ctr --address "$sock" -n k8s.io "$@"; fi
}

setup_kubectl() {
  need kubectl "Run this on the k3s server (or install kubectl and point KUBECONFIG at the cluster)."
  if [[ -z "${KUBECONFIG:-}" && -r /etc/rancher/k3s/k3s.yaml ]]; then export KUBECONFIG=/etc/rancher/k3s/k3s.yaml; fi
  kubectl get --raw /readyz >/dev/null 2>&1 \
    || die "Can't reach the cluster with kubectl. On the k3s server, run this with sudo."
}

check_traefik() {
  kubectl get crd ingressroutes.traefik.io >/dev/null 2>&1 \
    || die "Traefik's IngressRoute type isn't installed. Set the cluster up with devcluster.sh first."
}

valid_host() { [[ "$1" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]]; }
valid_branch() { [[ "$1" =~ ^[A-Za-z0-9._/-]+$ && "$1" != -* && "$1" != *..* ]]; }

# kv KEY: a value kept in the deploy-settings ConfigMap (empty if there isn't one).
kv() { kubectl -n "$NS" get configmap deploy-settings -o "go-template={{index .data \"$1\"}}" 2>/dev/null | grep -v '^<no value>$' || true; }

# The settings and state kept between runs.
DEPLOYED=""   # the commit running (with -dirty for uncommitted changes, image:REF for a registry image)
FAILED=""     # a commit of the branch that didn't build or start...
FAILS=0       # ...and how many times it failed: after MAX_TRIES it's skipped until there's a newer commit
MAX_TRIES=3
INTERVAL=""   # auto-update's interval, as last set
SAVED_HOST="" # the host of the running deployment

save_settings() {
  kubectl create namespace "$NS" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
  kubectl -n "$NS" create configmap deploy-settings \
    --from-literal=HOST="$HOST" --from-literal=BRANCH="$BRANCH" --from-literal=COMMIT="$DEPLOYED" \
    --from-literal=FAILED_COMMIT="$FAILED" --from-literal=FAILED_TRIES="$FAILS" --from-literal=EVERY="$INTERVAL" \
    --dry-run=client -o yaml | kubectl apply -f - >/dev/null
}

load_previous() {
  SAVED_HOST="$(kv HOST)"
  [[ -n "$HOST" ]] || HOST="$SAVED_HOST"
  [[ -n "$BRANCH" ]] || BRANCH="$(kv BRANCH)"
  DEPLOYED="$(kv COMMIT)"
  FAILED="$(kv FAILED_COMMIT)"
  FAILS="$(kv FAILED_TRIES)"
  [[ "$FAILS" =~ ^[0-9]+$ ]] || FAILS=0
  INTERVAL="$(kv EVERY)"
}

resolve_settings() {
  if [[ -z "$HOST" ]]; then
    local domain=""
    [[ -r "$DEVCLUSTER_CONFIG" ]] && domain="$(sed -n 's/^DOMAIN=//p' "$DEVCLUSTER_CONFIG" | head -n1)"
    [[ -n "$domain" ]] || die "Pass --host (e.g. --host fursuit.dev.example.com); no devcluster.sh domain was found."
    HOST="fursuit.$domain"
  fi
  HOST="${HOST,,}"
  valid_host "$HOST" || die "'$HOST' isn't a valid host name."
  [[ -n "$BRANCH" ]] || BRANCH=main
  valid_branch "$BRANCH" || die "'$BRANCH' isn't a valid branch name."
}

# render FILE: print a manifest with its {{PLACEHOLDERS}} filled in.
render() {
  local content
  content="$(<"$1")"
  content="${content//"{{HOST}}"/"$HOST"}"
  content="${content//"{{IMAGE}}"/"$IMAGE"}"
  content="${content//"{{PULL_POLICY}}"/"$PULL_POLICY"}"
  content="${content//"{{COMMIT}}"/"$COMMIT_LABEL"}"
  printf '%s\n' "$content"
}

# Only one deploy at a time (a manual one and auto-update's could otherwise overlap). `try`: give up quietly.
take_lock() {
  exec 9>"$LOCK_FILE"
  if ! flock -n 9; then
    if [[ "$1" == try ]]; then info "Another deploy is running; this check is skipped."; exit 0; fi
    info "Waiting for another deploy to finish..."
    flock 9
  fi
}

# Temporary files to remove on exit, and the commit update is deploying (recorded as failed if the script fails).
CLEANUP=()
UPDATING=""
on_exit() {
  local rc=$?
  local path
  for path in "${CLEANUP[@]}"; do rm -rf -- "$path"; done
  if [[ $rc -ne 0 && -n "$UPDATING" ]]; then
    if [[ "$FAILED" == "$UPDATING" ]]; then FAILS=$((FAILS + 1)); else FAILED="$UPDATING"; FAILS=1; fi
    save_settings 2>/dev/null || true
    if [[ $FAILS -ge $MAX_TRIES ]]; then
      warn "${UPDATING:0:12} failed $FAILS times, so it's skipped until $BRANCH has a newer commit. What was running stays."
    else
      warn "${UPDATING:0:12} wasn't deployed (try $FAILS of $MAX_TRIES); the next check tries again. What was running stays."
    fi
  fi
}
trap on_exit EXIT

# ---------------------------------------------------------------- git

# git on the checkout, read-only (no index refresh, so root never rewrites the owner's files).
git_r() { GIT_OPTIONAL_LOCKS=0 git -C "$SCRIPT_DIR" -c safe.directory="$SCRIPT_DIR" "$@"; }

# Fetch the branch as the checkout's owner, so their credentials (a deploy key, a stored token) are used, and never
# wait for a password: auto-update runs with nobody there to type one.
git_fetch() {
  local owner cmd=(git -C "$SCRIPT_DIR" -c safe.directory="$SCRIPT_DIR" fetch --quiet --no-tags "$REMOTE"
    "+refs/heads/$BRANCH:refs/remotes/$REMOTE/$BRANCH")
  owner="$(stat -c %U "$SCRIPT_DIR/.git")"
  if [[ $EUID -eq 0 && "$owner" != root ]]; then
    local home
    home="$(getent passwd "$owner" | cut -d: -f6)"
    setsid -w runuser -u "$owner" -- env HOME="$home" GIT_TERMINAL_PROMPT=0 "${cmd[@]}" </dev/null
  else
    setsid -w env GIT_TERMINAL_PROMPT=0 "${cmd[@]}" </dev/null
  fi
}

fetch_or_die() {
  git_r rev-parse --git-dir >/dev/null 2>&1 || die "$SCRIPT_DIR isn't a git checkout: clone the repository to update from it."
  git_fetch || die "Couldn't fetch $BRANCH from $REMOTE ($(git_r remote get-url "$REMOTE" 2>/dev/null || echo 'no remote')).
       Check the branch exists. The checkout also has to fetch without asking for a password: give
       $(stat -c %U "$SCRIPT_DIR/.git"), who owns it, a deploy key without a passphrase (see the README), then try: git fetch $REMOTE"
}

# ---------------------------------------------------------------- image

pick_builder() {
  if [[ -n "$BUILDER" ]]; then
    case "$BUILDER" in docker|podman|buildah) ;; *) die "--builder must be docker, podman or buildah." ;; esac
    need "$BUILDER" "Install it or pick another --builder."
    return
  fi
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then BUILDER=docker
  elif command -v podman >/dev/null 2>&1; then BUILDER=podman
  elif command -v buildah >/dev/null 2>&1; then BUILDER=buildah
  else
    info "No container builder found; installing buildah (from Ubuntu's repositories)."
    if ! { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq buildah >/dev/null; }; then
      die "Couldn't install buildah. Install docker, podman or buildah, or pass --image."
    fi
    BUILDER=buildah
  fi
}

# build_and_import CONTEXT TAG COMMIT: build the Dockerfile in CONTEXT and load the image into k3s.
build_and_import() {
  local context="$1" tag="$2" commit="$3"
  bold "Building the image"
  on_k3s_server || die "Run this on the k3s server to build there, or pass --image with an image from a registry."
  [[ -f "$context/Dockerfile" ]] || die "No Dockerfile in $context."
  pick_builder

  IMAGE="$LOCAL_IMAGE:$tag"
  info "$IMAGE with $BUILDER (the first build downloads the Node and nginx images; later ones reuse them)"
  local archive
  archive="$(mktemp --suffix=.tar)"
  CLEANUP+=("$archive")
  case "$BUILDER" in
    docker)
      # (BUILDX_GIT_INFO=0: the commit is passed in; buildx would only warn that root can't read the owner's checkout.)
      BUILDX_GIT_INFO=0 docker build --build-arg APP_COMMIT="$commit" -t "$IMAGE" "$context"
      docker save -o "$archive" "$IMAGE" ;;
    podman)
      podman build --network host --build-arg APP_COMMIT="$commit" -t "$IMAGE" "$context"
      podman save --format docker-archive -o "$archive" "$IMAGE" ;;
    buildah)
      buildah bud --network host --layers --build-arg APP_COMMIT="$commit" -t "$IMAGE" "$context"
      rm -f "$archive"
      buildah push "$IMAGE" "docker-archive:$archive:$IMAGE" ;;
  esac

  bold "Loading the image into k3s"
  k3s_ctr images import "$archive" >/dev/null
  rm -f "$archive"
  k3s_ctr images ls -q | grep -qx "$IMAGE" || die "The image didn't show up in k3s after importing it."
  info "Loaded $IMAGE"
}

# Remove images from earlier builds, in k3s and in the builder (the latest stays, as the builder's cache).
prune_images() {
  local old ref
  old="$(k3s_ctr images ls -q | grep "^$LOCAL_IMAGE:" | grep -vx "$IMAGE" || true)"
  if [[ -n "$old" ]]; then
    # shellcheck disable=SC2086 # one image per word
    k3s_ctr images rm $old >/dev/null 2>&1 || true
  fi
  # (All images, then ours by name: Buildah and Podman read a bare repository name as :latest.)
  old="$(case "$BUILDER" in
      docker) docker images --format '{{.Repository}}:{{.Tag}}' ;;
      podman) podman images --format '{{.Repository}}:{{.Tag}}' ;;
      buildah) buildah images --format '{{.Name}}:{{.Tag}}' ;;
    esac 2>/dev/null | grep "^$LOCAL_IMAGE:" | grep -vx "$IMAGE" || true)"
  for ref in $old; do
    "$BUILDER" rmi "$ref" >/dev/null 2>&1 || true
  done
  # and the untagged layers those builds left behind
  case "$BUILDER" in
    docker) docker image prune -f ;;
    podman) podman image prune -f ;;
    buildah) buildah rmi --prune ;;
  esac >/dev/null 2>&1 || true
}

# ---------------------------------------------------------------- deploying

# Apply the manifests for $IMAGE and wait for it; a version that doesn't start is rolled back.
apply_and_wait() {
  bold "Deploying to https://$HOST"
  kubectl create namespace "$NS" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
  render "$MANIFEST_DIR/app.yaml" | kubectl apply -f - >/dev/null
  if ! kubectl -n "$NS" rollout status "deployment/$APP" --timeout=180s >/dev/null; then
    if kubectl -n "$NS" rollout undo "deployment/$APP" >/dev/null 2>&1; then
      die "The new version didn't become ready, so the previous one was kept. See: kubectl -n $NS get pods"
    fi
    die "The app didn't become ready. See: kubectl -n $NS get pods"
  fi
  info "Running $IMAGE"
}

check_app() {
  bold "Checking https://$HOST"
  local url="https://$HOST/health" args=(-s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 10) code="" try
  # On the server, go through Traefik directly (also works before DNS has caught up).
  if on_k3s_server; then args+=(--resolve "$HOST:443:127.0.0.1"); fi
  # Traefik takes a few seconds to pick up a new route.
  for try in 1 2 3 4 5 6 7 8 9 10; do
    code="$(curl "${args[@]}" "$url" || true)"
    if [[ "$code" == 200 ]]; then info "The app answers through Traefik over HTTPS."; return; fi
    code="$(curl "${args[@]}" -k "$url" || true)"
    if [[ "$code" == 200 ]]; then
      warn "The app answers, but the certificate isn't trusted yet (still being issued, or Let's Encrypt staging)."
      return
    fi
    [[ $try -eq 10 ]] || sleep 3
  done
  warn "https://$HOST/health answered '$code'. See: kubectl -n kube-system logs deploy/traefik"
}

cmd_deploy() {
  setup_kubectl
  check_traefik
  [[ -d "$MANIFEST_DIR" ]] || die "Can't find $MANIFEST_DIR."
  load_previous
  resolve_settings

  local built=0
  if [[ -n "$IMAGE" ]]; then
    PULL_POLICY=IfNotPresent
    COMMIT_LABEL="image:$IMAGE"
  else
    need_root
    take_lock wait
    local tag commit="" shown=""   # shown: the commit in the About box
    if commit="$(git_r rev-parse HEAD 2>/dev/null)"; then
      tag="${commit:0:12}"
      shown="${commit:0:7}"
      COMMIT_LABEL="$commit"
      # Uncommitted changes get their own tag, so every deploy of them rolls out.
      if [[ -n "$(git_r status --porcelain 2>/dev/null)" ]]; then
        tag+="-dirty-$(date +%Y%m%d%H%M%S)"
        shown+="-dirty"
        COMMIT_LABEL="$commit-dirty"
      fi
    else
      tag="build-$(date +%Y%m%d%H%M%S)"
      COMMIT_LABEL="unknown"
    fi
    build_and_import "$SCRIPT_DIR" "$tag" "$shown"
    PULL_POLICY=Never   # it's only in this server's k3s, not in any registry
    built=1
  fi

  apply_and_wait
  DEPLOYED="$COMMIT_LABEL"
  save_settings
  [[ $built -eq 0 ]] || prune_images
  check_app
  print_summary
}

cmd_update() {
  need_root
  setup_kubectl
  check_traefik
  [[ -d "$MANIFEST_DIR" ]] || die "Can't find $MANIFEST_DIR."
  [[ -z "$IMAGE" ]] || die "update builds the branch; to deploy an image, use: sudo $SCRIPT deploy --image $IMAGE"
  take_lock try
  load_previous
  resolve_settings
  fetch_or_die

  local target subject
  target="$(git_r rev-parse --verify "refs/remotes/$REMOTE/$BRANCH^{commit}")"
  subject="$(git_r log -1 --format=%s "$target")"
  if [[ $FORCE -eq 0 && "$DEPLOYED" == "$target" ]]; then
    if [[ "$HOST" == "$SAVED_HOST" ]]; then
      info "Up to date: ${target:0:12} ($BRANCH) is running."
      save_settings   # keeps a --branch given with update
      return
    fi
    # Only the address changed: the same image under the new name.
    IMAGE="$(kubectl -n "$NS" get deployment "$APP" -o jsonpath='{.spec.template.spec.containers[0].image}')"
    PULL_POLICY=Never
    COMMIT_LABEL="$target"
    apply_and_wait
    save_settings
    check_app
    return
  fi
  if [[ $FORCE -eq 0 && "$FAILED" == "$target" && $FAILS -ge $MAX_TRIES ]]; then
    info "${target:0:12} ($BRANCH) failed $FAILS times; waiting for a newer commit (or: sudo $SCRIPT update --force)."
    return
  fi
  bold "Deploying ${target:0:12} from $BRANCH: $subject"
  # The image is built from the branch, but this script and the Kubernetes manifests come from the checkout: say so
  # when the branch has changed them.
  if ! git_r diff --quiet HEAD "$target" -- deploy-cluster.sh deploy/k8s 2>/dev/null; then
    info "Note: $BRANCH has changes to deploy-cluster.sh or deploy/k8s; git pull in $SCRIPT_DIR to use them."
  fi

  # Build from a clean copy of that commit, so the checkout's own files (and any changes in it) are left alone.
  UPDATING="$target"
  local context
  context="$(mktemp -d)"
  CLEANUP+=("$context")
  git_r archive --format=tar "$target" | tar -x -C "$context"
  # A timestamp too, so a forced rebuild of the same commit still rolls out.
  build_and_import "$context" "${target:0:12}-$(date +%Y%m%d%H%M%S)" "${target:0:7}"
  PULL_POLICY=Never
  COMMIT_LABEL="$target"
  apply_and_wait
  UPDATING=""
  DEPLOYED="$target"
  FAILED=""
  FAILS=0
  save_settings
  prune_images
  check_app
}

# ---------------------------------------------------------------- auto-update

# A systemd time span of at least a minute: 90s, 5m, 10min, 2h...
interval_seconds() {
  [[ "$1" =~ ^([0-9]+)(s|sec|m|min|h|hr)$ ]] || return 1
  local n="${BASH_REMATCH[1]}"
  case "${BASH_REMATCH[2]}" in s|sec) echo "$n" ;; m|min) echo $((n * 60)) ;; h|hr) echo $((n * 3600)) ;; esac
}

auto_update_on() {
  need_root
  [[ -d /run/systemd/system ]] || die "auto-update uses a systemd timer, and systemd isn't running here."
  setup_kubectl
  check_traefik
  load_previous
  resolve_settings
  EVERY="${EVERY:-${INTERVAL:-10min}}"
  local secs
  secs="$(interval_seconds "$EVERY")" || die "--every takes a time like 5m, 10min or 1h, not '$EVERY'."
  [[ $secs -ge 60 ]] || die "--every has to be at least a minute."
  INTERVAL="$EVERY"

  bold "Checking that $BRANCH can be fetched without a password"
  fetch_or_die
  info "OK: $BRANCH is at $(git_r rev-parse --short=12 "refs/remotes/$REMOTE/$BRANCH")"
  save_settings

  bold "Installing the $UNIT timer"
  local exec="${SCRIPT//%/%%}"   # % and $ mean something in unit files
  exec="${exec//\$/\$\$}"
  cat >"$UNIT_DIR/$UNIT.service" <<EOF
# Written by $SCRIPT (auto-update on). Remove with: sudo $SCRIPT auto-update off
[Unit]
Description=Fursuit Designer: deploy new commits on $BRANCH
Wants=network-online.target
After=network-online.target k3s.service

[Service]
Type=oneshot
ExecStart="$exec" update
Environment=HOME=/root
Nice=10
IOSchedulingClass=idle
TimeoutStartSec=1h
EOF
  cat >"$UNIT_DIR/$UNIT.timer" <<EOF
# Written by $SCRIPT (auto-update on). Remove with: sudo $SCRIPT auto-update off
[Unit]
Description=Fursuit Designer: check $BRANCH for new commits every $EVERY

[Timer]
# 2 minutes after boot (or right away when turned on later), then $EVERY after each check finishes.
OnBootSec=2min
OnUnitInactiveSec=$EVERY
RandomizedDelaySec=30s

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now "$UNIT.timer" >/dev/null 2>&1 || die "Couldn't start $UNIT.timer. See: systemctl status $UNIT.timer"
  systemctl start --no-block "$UNIT.service"   # the first check, now, in the background
  info "Checking $BRANCH every $EVERY; the first check has started."
  info "Follow it with: sudo $SCRIPT auto-update status   (or: journalctl -u $UNIT -f)"
}

auto_update_off() {
  need_root
  if [[ -f "$UNIT_DIR/$UNIT.timer" ]]; then
    systemctl disable --now "$UNIT.timer" >/dev/null 2>&1 || true
    systemctl stop "$UNIT.service" >/dev/null 2>&1 || true
    rm -f "$UNIT_DIR/$UNIT.timer" "$UNIT_DIR/$UNIT.service"
    systemctl daemon-reload
    info "Auto-update is off. What's deployed stays; update by hand with: sudo $SCRIPT update"
  else
    info "Auto-update isn't on."
  fi
}

auto_update_status() {
  if [[ ! -f "$UNIT_DIR/$UNIT.timer" ]]; then
    info "Auto-update is off. Turn it on with: sudo $SCRIPT auto-update on"
    return
  fi
  local every
  every="$(sed -n 's/^OnUnitInactiveSec=//p' "$UNIT_DIR/$UNIT.timer")"
  info "Auto-update is on: it checks every $every."
  systemctl list-timers "$UNIT.timer" --no-pager 2>/dev/null | sed 's/^/    /' | head -n 2
  bold "Last runs"
  journalctl -u "$UNIT.service" -n 20 --no-pager -o cat 2>/dev/null | sed 's/^/    /' || true
}

cmd_auto_update() {
  case "${POSITIONAL[0]:-status}" in
    on) auto_update_on ;;
    off) auto_update_off ;;
    status) auto_update_status ;;
    *) die "auto-update takes on, off or status." ;;
  esac
}

# ---------------------------------------------------------------- other commands

print_summary() {
  bold "Done"
  cat <<EOF
    Open https://$HOST on a device on your Meshnet.

    Keep it on the newest commit of $BRANCH by itself:  sudo $SCRIPT auto-update on
    Or update by hand:                              sudo $SCRIPT update
    Status / logs:                                  sudo $SCRIPT status | logs
EOF
}

cmd_status() {
  setup_kubectl
  load_previous
  bold "Pods"
  kubectl -n "$NS" get pods -o wide 2>/dev/null || warn "Not deployed (no namespace $NS)."
  bold "Deployed"
  info "Image:  $(kubectl -n "$NS" get deployment "$APP" -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null || echo none)"
  info "Commit: ${DEPLOYED:-none}"
  if [[ -n "$BRANCH" ]] && git_r rev-parse --verify -q "refs/remotes/$REMOTE/$BRANCH" >/dev/null 2>&1; then
    local last
    last="$(git_r rev-parse "refs/remotes/$REMOTE/$BRANCH")"
    if [[ "$last" == "$DEPLOYED" ]]; then info "That's the newest commit of $BRANCH fetched so far."
    else info "$BRANCH was last fetched at ${last:0:12}."; fi
  fi
  if [[ -n "$FAILED" ]]; then
    if [[ $FAILS -ge $MAX_TRIES ]]; then warn "${FAILED:0:12} from ${BRANCH:-main} failed $FAILS times; it's skipped until there's a newer commit."
    else warn "${FAILED:0:12} from ${BRANCH:-main} failed to deploy $FAILS time(s); the next check tries again."; fi
  fi
  bold "Auto-update"
  auto_update_status
  if [[ -n "$HOST" ]]; then check_app; fi
}

cmd_logs() {
  setup_kubectl
  kubectl -n "$NS" logs "deployment/$APP" --all-containers --tail=200 -f
}

cmd_manifests() {
  HOST="${HOST:-fursuit.dev.example.com}"
  IMAGE="${IMAGE:-$LOCAL_IMAGE:TAG}"
  PULL_POLICY=$([[ "$IMAGE" == "$LOCAL_IMAGE:"* ]] && echo Never || echo IfNotPresent)
  COMMIT_LABEL=example
  render "$MANIFEST_DIR/app.yaml"
}

cmd_uninstall() {
  need_root
  setup_kubectl
  if [[ $ASSUME_YES -eq 0 ]]; then
    [[ -t 0 ]] || die "Pass -y to confirm."
    local answer=""
    read -r -p "Remove the Fursuit Designer from the cluster and stop auto-update? [y/N] " answer
    [[ "$answer" == [yY]* ]] || die "Cancelled."
  fi
  auto_update_off
  if kubectl get namespace "$NS" >/dev/null 2>&1; then kubectl delete namespace "$NS" --wait=true
  else info "Nothing deployed (no namespace $NS)."; fi
  if on_k3s_server; then
    local images
    images="$(k3s_ctr images ls -q | grep "^$LOCAL_IMAGE:" || true)"
    # shellcheck disable=SC2086 # one image per word
    [[ -z "$images" ]] || k3s_ctr images rm $images >/dev/null 2>&1 || true
  fi
  info "Removed."
}

# ---------------------------------------------------------------- parse arguments

COMMAND="deploy"
if [[ $# -gt 0 && "$1" != -* ]]; then COMMAND="$1"; shift; fi
POSITIONAL=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --host|--branch|--every|--image|--builder) [[ $# -ge 2 && -n "$2" ]] || die "$1 needs a value." ;;
  esac
  case "$1" in
    --host) HOST="$2"; shift ;;
    --branch) BRANCH="$2"; shift ;;
    --every) EVERY="$2"; shift ;;
    --image) IMAGE="$2"; shift ;;
    --builder) BUILDER="$2"; shift ;;
    --force) FORCE=1 ;;
    -y|--yes) ASSUME_YES=1 ;;
    -h|--help) usage; exit 0 ;;
    -*) usage >&2; die "Unknown option: $1" ;;
    *) POSITIONAL+=("$1") ;;
  esac
  shift
done

PULL_POLICY=""
COMMIT_LABEL=""
case "$COMMAND" in
  deploy) cmd_deploy ;;
  update) cmd_update ;;
  auto-update) cmd_auto_update ;;
  status) cmd_status ;;
  logs) cmd_logs ;;
  manifests) cmd_manifests ;;
  uninstall) cmd_uninstall ;;
  help|-h|--help) usage ;;
  *) usage >&2; die "Unknown command: $COMMAND" ;;
esac
