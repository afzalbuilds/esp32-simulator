#!/usr/bin/env python3
"""Restarts a real board with its EN line and prints what it says. Only the standard library, for Mac and Linux.
   serial.py <port> <seconds> [text that ends it] [--send-after TEXT ANSWER]"""
import fcntl, os, select, struct, sys, termios, time

args = sys.argv[1:]
send_after = answer = None
if '--send-after' in args:
    i = args.index('--send-after'); send_after, answer = args[i + 1].encode(), args[i + 2].encode().decode('unicode_escape').encode(); del args[i:i + 3]
port, seconds, end = args[0], float(args[1]), (args[2].encode() if len(args) > 2 else None)
fd = os.open(port, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
fcntl.ioctl(fd, termios.TIOCEXCL)   # nobody else may open it now
a = termios.tcgetattr(fd)
a[0] = a[1] = a[3] = 0
a[2] = termios.CS8 | termios.CREAD | termios.CLOCAL
a[4] = a[5] = termios.B115200
termios.tcsetattr(fd, termios.TCSANOW, a)
def lines(dtr, rts):   # EN is low while RTS is on and DTR is off
    now = struct.unpack('I', fcntl.ioctl(fd, termios.TIOCMGET, struct.pack('I', 0)))[0]
    now = now & ~(termios.TIOCM_DTR | termios.TIOCM_RTS) | (termios.TIOCM_DTR if dtr else 0) | (termios.TIOCM_RTS if rts else 0)
    fcntl.ioctl(fd, termios.TIOCMSET, struct.pack('I', now))
lines(False, True); low = quiet = time.time()   # it stands still now. What still comes is old and does not count
while time.time() - quiet < 0.15 and time.time() - low < 1:
    if select.select([fd], [], [], 0.05)[0]:
        try: os.read(fd, 65536); quiet = time.time()
        except BlockingIOError: pass
termios.tcflush(fd, termios.TCIOFLUSH); lines(False, False)
start, seen, sent, marks = time.time(), b'', False, {}
while time.time() - start < seconds:
    if select.select([fd], [], [], 0.05)[0]:
        try: data = os.read(fd, 4096)
        except BlockingIOError: continue
        seen += data
        for word in (b'ets ', b'=begin', b'=end 1'):
            if word in seen and word not in marks: marks[word] = time.time() - start
        marks.setdefault(b'first byte', time.time() - start); marks[b'starts'] = seen.count(b'ets Jul'); sys.stdout.buffer.write(data); sys.stdout.buffer.flush()
        if send_after and not sent and send_after in seen: sent = True; time.sleep(0.1); os.write(fd, answer)
        if end and end in seen[-4000:]: time.sleep(0.2); break
os.close(fd)
sys.stderr.write('\n#times ' + ' '.join(f"{k.decode().strip().replace(' ', '_')}={v if isinstance(v, int) else round(v, 3)}" for k, v in marks.items()) + f' bytes={len(seen)}\n')
sys.exit(0 if not end or end in seen else 3)
