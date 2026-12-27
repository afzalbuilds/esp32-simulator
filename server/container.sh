#!/bin/sh
# The first thing that runs in the container, see Dockerfile.
# The simulator and the sketches work without the rights of "root". They get the rights of the person who owns the folder /data,
# so you can open and change the files in it. A folder that Docker made for you belongs to "root": it gets a normal owner here.
set -e
if [ "$(id -u)" = 0 ]; then
  owner=$(stat -c %u /data) group=$(stat -c %g /data)
  if [ "$owner" = 0 ]; then owner=1000 group=1000; fi
  find /data ! -uid "$owner" -exec chown "$owner:$group" {} + || true    # also files that came with "docker cp": they belong to somebody else
  exec setpriv --reuid="$owner" --regid="$group" --clear-groups --no-new-privs -- env HOME=/tmp tini -- "$@"    # /data is only for the things of the user
fi
exec tini -- "$@"    # "docker run --user" already chose somebody
