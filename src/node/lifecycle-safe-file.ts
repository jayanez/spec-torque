import { spawn } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

// Node does not expose openat/renameat. The POSIX helper pins each directory
// and refuses symlinks before opening or replacing a Lifecycle document.
const helper = String.raw`
import base64, hashlib, json, os, stat, sys, uuid

if not all(hasattr(os, flag) for flag in ('O_DIRECTORY', 'O_NOFOLLOW', 'O_NONBLOCK')) or os.open not in os.supports_dir_fd or os.rename not in os.supports_dir_fd:
    sys.exit(4)

def directory(parent, name):
    return os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)

def read(parent, name, durable=False):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
    with os.fdopen(fd, 'rb') as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 1000000:
            raise ValueError()
        data = f.read(1000001)
        if len(data) > 1000000: raise ValueError()
        if durable: os.fsync(f.fileno())
        return data, info

try:
    request = json.loads(sys.stdin.buffer.read(2200000))
    root, path = request['root'], request['path']
    parts = path.split('/')
    if not root.startswith('/') or any(p in ('', '.', '..') for p in parts) or not path.lower().endswith('.md'):
        raise ValueError()
    fd = os.open('/', os.O_RDONLY | os.O_DIRECTORY)
    try:
        for part in root.split('/')[1:] + parts[:-1]:
            if not part: continue
            child = directory(fd, part)
            os.close(fd)
            fd = child
        name = parts[-1]
        if request['action'] in ('read', 'verify'):
            durable = request['action'] == 'verify'
            data, info = read(fd, name, durable)
            if durable:
                os.fsync(fd)
                current = os.stat(name, dir_fd=fd, follow_symlinks=False)
                if (current.st_dev, current.st_ino) != (info.st_dev, info.st_ino): sys.exit(3)
            sys.stdout.buffer.write(data)
        else:
            lockname = name + '.spectorque-lock'
            temp = name + '.' + str(uuid.uuid4()) + '.tmp'
            lock = os.open(lockname, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=fd)
            os.close(lock)
            created = False
            try:
                data, info = read(fd, name)
                if info.st_uid != os.getuid(): raise ValueError()
                if hashlib.sha256(data).hexdigest() != request['hash']: sys.exit(3)
                updated = base64.b64decode(request['updated'], validate=True)
                if len(updated) > 1000000: raise ValueError()
                out = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=fd)
                created = True
                with os.fdopen(out, 'wb') as f:
                    f.write(updated)
                    f.flush()
                    os.fchmod(f.fileno(), stat.S_IMODE(info.st_mode) & 0o777)
                    os.fsync(f.fileno())
                current, current_info = read(fd, name)
                if current != data or (current_info.st_dev, current_info.st_ino) != (info.st_dev, info.st_ino):
                    sys.exit(3)
                # The lock coordinates SpecTorque writers; other editors do not
                # participate in the final check and rename.
                os.replace(temp, name, src_dir_fd=fd, dst_dir_fd=fd)
                created = False
                os.fsync(fd)
            finally:
                if created:
                    try: os.unlink(temp, dir_fd=fd)
                    except FileNotFoundError: pass
                os.unlink(lockname, dir_fd=fd)
    finally:
        os.close(fd)
except SystemExit:
    raise
except Exception:
    sys.exit(2)
`;

export class SecureLocalFilesUnavailable extends Error {
  constructor() { super('Secure local Lifecycle updates require POSIX and Python 3.'); }
}

export async function lifecycleFile(root: string, path: string, update?: { hash: string; text: string },
  durable = false): Promise<Buffer> {
  if (process.platform === 'win32') throw new SecureLocalFilesUnavailable();
  if (!path || isAbsolute(path) || path.includes('\\') || path.includes('\0') ||
      path.split('/').some(part => !part || part === '.' || part === '..') || !/\.md$/i.test(path)) {
    throw new Error('Invalid local Lifecycle path.');
  }
  const canonicalRoot = await realpath(root);
  const input = JSON.stringify({ root: canonicalRoot, path, action: update ? 'write' : durable ? 'verify' : 'read',
    ...(update ? { hash: update.hash, updated: Buffer.from(update.text).toString('base64') } : {}) });
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['-I', '-c', helper], { stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    let size = 0;
    const timeout = setTimeout(() => child.kill(), 15_000);
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1_000_000) child.kill();
      else chunks.push(chunk);
    });
    child.on('error', () => { clearTimeout(timeout); reject(new SecureLocalFilesUnavailable()); });
    child.on('close', code => {
      clearTimeout(timeout);
      if (code === 0 && size <= 1_000_000) resolve(Buffer.concat(chunks));
      else if (code === 4) reject(new SecureLocalFilesUnavailable());
      else reject(new Error(code === 3 ? 'Source changed: this edit is stale.' : 'Secure local Lifecycle file access failed.'));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
