#!/bin/bash
# Dev server of one working copy, on its own port.
#   wt.sh serve <dir-of-checkout> <port>     start (returns when the server answers)
#   wt.sh stop  <dir-of-checkout> <port>     stop that server only
set -e
cmd=$1; dir=$(cd "$2" && pwd); port=$3
if [ "$cmd" = serve ]; then
  if curl -s -o /dev/null "http://127.0.0.1:$port/"; then echo "already serving on $port"; exit 0; fi
  (setsid nohup npx --prefix "$dir/client" vite "$dir/client" --port "$port" --strictPort --host 127.0.0.1 > "$dir/../dev_$port.log" 2>&1 &)
  for i in $(seq 1 400); do curl -s -o /dev/null "http://127.0.0.1:$port/" && { echo "serving $dir on $port"; exit 0; }; done
  echo "server did not start, see $dir/../dev_$port.log"; exit 1
elif [ "$cmd" = stop ]; then
  pkill -f "vite $dir/client --port $port" && echo stopped || echo "not running"
fi
