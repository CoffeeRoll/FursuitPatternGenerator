#!/usr/bin/env python3
"""Where the relay stands, from the workflow journals.

  state.py [--write]

Reads every run's journal.jsonl (oldest first), prints per attempt which stages are finished and the
"pre" argument for the next launch of tools/workflow_relay2.js. With --write it also saves the finished
stages' results where the next run's prompts look for them:
  out/<k>/REPORT.json        the build relay's report
  out/<k>/REVIEW_look.json   the look review        out/<k>/REVIEW_code.json   the code review
  out/<k>/FINAL_REPORT.json  the refine relay's report (with dispositions)
"""
import glob, json, os, re, sys

S = '/tmp/claude-0/s/720324897355/scratchpad/v2'
ROOT = '/root/.claude/projects/-home-user-FursuitPatternGenerator/26d65405-ccbf-5323-8664-65a8d1b49e2c/subagents/workflows'
MAX_BUILD = {'a': 5, 'b': 5, 'c': 10}
MAX_REFINE = 3
MAX_CRITIC = 2
write = '--write' in sys.argv

runs = sorted(glob.glob(ROOT + '/wf_*/journal.jsonl'), key=os.path.getmtime)
st = {k: dict(buildLegs=0, build=None, report=None, look=None, code=None, lookLegs=0, codeLegs=0, refineLegs=0, refine=None, final=None, running=[]) for k in 'abc'}
for jp in runs:
    labels = {}
    done = set()
    for line in open(jp):
        try:
            j = json.loads(line)
        except Exception:
            continue
        if j.get('type') == 'started':
            labels[j['agentId']] = j['label']
        elif j.get('type') == 'result':
            done.add(j['agentId'])
            label = labels.get(j['agentId'], '')
            r = j.get('result')
            m = re.match(r'(build|refine|critique|report):([abc])(?: (look|code|final))?(?: leg (\d+))?$', label)
            if not m or r is None:
                continue
            kind, k, what, leg = m.group(1), m.group(2), m.group(3), m.group(4)
            s = st[k]
            if kind == 'build':
                s['buildLegs'] = max(s['buildLegs'], int(leg))
                if r.get('report'):
                    s['report'] = r['report']
                if r.get('finished'):
                    s['build'] = r.get('commit')
            elif kind == 'report' and what is None:
                s['report'] = r
            elif kind == 'critique':
                if leg is None or r.get('complete') or int(leg) >= MAX_CRITIC:
                    s[what] = r
                else:
                    s[what + 'Legs'] = max(s[what + 'Legs'], int(leg))
            elif kind == 'refine':
                # a refine relay belongs to the reviews before it: legs count from the last reviews on
                s['refineLegs'] = max(s['refineLegs'], int(leg))
                if r.get('report'):
                    s['final'] = r['report']
                if r.get('finished'):
                    s['refine'] = r.get('commit')
            elif kind == 'report' and what == 'final':
                s['final'] = r
    for aid, label in labels.items():
        if aid not in done and jp == runs[-1]:
            m = re.match(r'\w+:([abc])', label)
            if m:
                st[m.group(1)]['running'].append(f'{label} [{os.path.basename(os.path.dirname(jp))}]')

# what earlier machines finished (their journals are gone): STATE.json holds the args printed at the last freeze
frozen = {}
if os.path.exists(S + '/STATE.json'):
    frozen = json.load(open(S + '/STATE.json')).get('pre', {})

pre = {}
for k in 'abc':
    s = st[k]
    p = {}
    f = frozen.get(k, {})
    if f.get('build') and not s['report']:
        s['report'] = True; s['build'] = s['build'] or 'frozen'
    s['buildLegs'] = max(s['buildLegs'], f.get('buildStart', 1) - 1)
    for w in ('look', 'code'):
        if f.get(w) and not s[w]:
            s[w] = {'defects': [], 'frozen': True}
        s[w + 'Legs'] = max(s[w + 'Legs'], f.get(w + 'Start', 1) - 1)
    if f.get('refine') and not s['refine']:
        s['refine'] = 'frozen'
    s['refineLegs'] = max(s['refineLegs'], f.get('refineStart', 1) - 1)
    build_done = bool(s['report']) and (s['build'] or s['buildLegs'] >= MAX_BUILD[k])
    if build_done:
        p['build'] = True
    elif s['buildLegs']:
        p['buildStart'] = s['buildLegs'] + 1
    for w in ('look', 'code'):
        if s[w]:
            p[w] = True
        elif s[w + 'Legs']:
            p[w + 'Start'] = s[w + 'Legs'] + 1
    ov = f'{S}/out/{k}/OVERRIDE.json'
    if os.path.exists(ov):
        p.update(json.load(open(ov)))
        for w in ('look', 'code'):
            if p.get(w):
                p.pop(w + 'Start', None)
    refine_done = bool(s['refine']) or s['refineLegs'] >= MAX_REFINE
    if refine_done:
        p['refine'] = True
    elif s['refineLegs']:
        p['refineStart'] = s['refineLegs'] + 1
    if p:
        pre[k] = p
    def sev(r):
        c = {}
        for d in (r or {}).get('defects', []):
            c[d['severity']] = c.get(d['severity'], 0) + 1
        return ', '.join(f"{c[x]} {x}" for x in ('blocker', 'major', 'minor', 'polish') if x in c) or 'none'
    print(f"== {k}: build {'DONE at ' + str(s['build']) if build_done else 'legs done ' + str(s['buildLegs'])}"
          f" | look {'done (' + sev(s['look']) + ')' if s['look'] else ('on file' if p.get('look') else 'legs done ' + str(s['lookLegs']))} | code {'done (' + sev(s['code']) + ')' if s['code'] else ('on file' if p.get('code') else 'legs done ' + str(s['codeLegs']))}"
          f" | refine {'DONE at ' + str(s['refine']) if s['refine'] else 'legs done ' + str(s['refineLegs'])}"
          f" | final report {'yes' if s['final'] else 'no'}")
    for x in s['running']:
        print('     started without a result:', x)
    if write:
        o = f'{S}/out/{k}'
        for name, val in (('REPORT.json', s['report'] if build_done else None), ('REVIEW_look.json', s['look']), ('REVIEW_code.json', s['code']), ('FINAL_REPORT.json', s['final'])):
            if val and val is not True and not (isinstance(val, dict) and val.get('frozen')):
                json.dump(val, open(f'{o}/{name}', 'w'), indent=1)
                print('     wrote', f'{o}/{name}')
print()
print('args for the next launch:')
print(json.dumps({'pre': pre}))
