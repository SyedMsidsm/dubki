"""A stand-in for Python's `fcntl`, which Windows does not have.

Hikidashi locks a file so that two of its programs never change its database at once.
Dubki gives each run a database of its own (see hikidashi_bridge.py), so these do nothing.
"""
LOCK_SH, LOCK_EX, LOCK_NB, LOCK_UN = 1, 2, 4, 8


def flock(file, operation):
    pass
