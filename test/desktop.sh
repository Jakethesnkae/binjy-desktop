#!/bin/bash
# A small desktop for the tests on Linux, which blends windows as real ones do: xvfb-run -a test/desktop.sh npm test
openbox & xcompmgr 2>/dev/null & sleep 1
DESKTOP=1 "$@"; code=$?
kill %1 %2; exit $code
