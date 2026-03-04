import sys
import os
import pty
import select

def bridge(command):
    pid, fd = pty.fork()
    if pid == 0: # child
        os.execv('/bin/bash', ['/bin/bash', '-c', command])
    else: # parent
        try:
            while True:
                r, w, e = select.select([sys.stdin, fd], [], [])
                if sys.stdin in r:
                    data = os.read(sys.stdin.fileno(), 1024)
                    if not data:
                        break
                    os.write(fd, data)
                if fd in r:
                    data = os.read(fd, 1024)
                    if not data:
                        break
                    os.write(sys.stdout.fileno(), data)
        except (IOError, OSError):
            pass

if __name__ == "__main__":
    bridge(sys.argv[1])
