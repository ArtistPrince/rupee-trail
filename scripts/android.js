// Builds the Android app without Gradle:  node scripts/android.js
// Needs ANDROID_HOME and JAVA_HOME. The signing key stays outside this project, in ../android-signing. Keep a copy of it:
// a phone accepts an update only if it is signed with the same key.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const VERSION = { code: 1, name: '1.0' }, LEAST = '29', TARGET = '34';
const exe = process.platform === 'win32' ? '.exe' : '', root = resolve(import.meta.dirname, '..'), src = join(root, 'android');
const tools = join(process.env.ANDROID_HOME, 'build-tools', '36.0.0'), platform = join(process.env.ANDROID_HOME, 'platforms', 'android-34', 'android.jar'), jdk = (n) => join(process.env.JAVA_HOME, 'bin', n + exe);
const run = (cmd, args, options = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...options });
const files = (dir, end) => readdirSync(dir, { recursive: true }).map((f) => join(dir, String(f))).filter((f) => f.endsWith(end) && statSync(f).isFile());
const out = mkdtempSync(join(tmpdir(), 'expense-diary-')), at = (...p) => join(out, ...p);
for (const d of ['gen', 'classes', 'test', 'dex']) mkdirSync(at(d));

run(jdk('javac'), ['-encoding', 'UTF-8', '-d', at('test'), join(src, 'src/app/expensediary/Rules.java'), join(src, 'test/RulesTest.java')]);
run(jdk('java'), ['-Dstdout.encoding=UTF-8', '-cp', at('test'), 'app.expensediary.RulesTest']);

run(join(tools, `aapt2${exe}`), ['compile', '--dir', join(src, 'res'), '-o', at('res.zip')]);
run(join(tools, `aapt2${exe}`), ['link', '-I', platform, '--manifest', join(src, 'AndroidManifest.xml'), '--java', at('gen'), '--min-sdk-version', LEAST, '--target-sdk-version', TARGET, '--version-code', String(VERSION.code), '--version-name', VERSION.name, '-o', at('base.apk'), at('res.zip')]);
run(jdk('javac'), ['-encoding', 'UTF-8', '-source', '17', '-target', '17', '-Xlint:-options', '-Xlint:-deprecation', '-classpath', platform, '-d', at('classes'), ...files(join(src, 'src'), '.java'), ...files(at('gen'), '.java')]);
run(jdk('java'), ['-cp', join(tools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--release', '--lib', platform, '--min-api', LEAST, '--output', at('dex'), ...files(at('classes'), '.class')]);
run(jdk('jar'), ['uf0M', at('base.apk'), '-C', at('dex'), 'classes.dex']);
run(join(tools, `zipalign${exe}`), ['-f', '-p', '4', at('base.apk'), at('aligned.apk')]);

const safe = resolve(root, '..', 'android-signing'), store = join(safe, 'expense-diary.jks'), secret = join(safe, 'password.txt');
if (!existsSync(store)) {
  mkdirSync(safe, { recursive: true }); writeFileSync(secret, randomBytes(24).toString('base64url'), { flag: 'wx' });
  run(jdk('keytool'), ['-genkeypair', '-keystore', store, '-storepass:file', secret, '-alias', 'diary', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '12000', '-dname', 'CN=My Expense Diary']);
}
const apk = resolve(root, '..', 'My-Expense-Diary.apk'), signer = ['-jar', join(tools, 'lib', 'apksigner.jar')];
run(jdk('java'), [...signer, 'sign', '--ks', store, '--ks-pass', `file:${secret}`, '--out', apk, at('aligned.apk')]);
run(jdk('java'), [...signer, 'verify', '--print-certs', apk]);
console.log(`${apk}  ${Math.round(readFileSync(apk).length / 1024)} KB`);
