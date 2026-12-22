#!/bin/sh
export DBUS_SESSION_BUS_ADDRESS=disabled:
exec unshare --user --map-current-user --net --keep-caps sh -ec '
  ip link set lo up
  ip link add out type veth peer name far
  ip link set out addrgenmode none
  ip link set far addrgenmode none
  ip addr add 192.0.2.1/24 dev out
  ip link set far up
  ip link set out up
  exec setpriv --ambient-caps=-all --inh-caps=-all "$@"
' sh "$@"
