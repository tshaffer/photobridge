// Ted's sign-in settings for the PhotoBridge service on this Mac.
//   pnpm signin passphrase      set or change the Approve passphrase (typed twice, hidden; stored only as a salted hash)
//   pnpm signin open [minutes]  let a ChatGPT connector register (default 10 minutes), when connecting ChatGPT for the first time
//   pnpm signin close           close registration now
//   pnpm signin forget          remove every registered connector (ChatGPT must then be connected again)
//   pnpm signin status          what is set, without showing anything secret
// Changes take effect without restarting the service, except that a lockout ends only with a restart.
import { createInterface } from 'node:readline';
import { closeRegistration, forgetClients, hasPassphrase, loadClients, openRegistration, registrationOpenUntil, setPassphrase, signinDir } from './signin-store.ts';

const [cmd, arg] = process.argv.slice(2);
const hidden = (prompt: string) => new Promise<string>((resolve) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true }) as any;
  rl._writeToOutput = (s: string) => { if (s.startsWith(prompt)) process.stdout.write(prompt); };
  rl.question(prompt, (a: string) => { rl.close(); process.stdout.write('\n'); resolve(a); });
});

switch (cmd) {
  case 'passphrase': {
    if (!process.stdin.isTTY) { console.error('Run this yourself in Terminal, so the passphrase is typed and never passes through anything else.'); process.exit(1); }
    const a = await hidden('New passphrase (at least 12 characters; nothing will show): '), b = await hidden('Type it again: ');
    if (a !== b) { console.error('They differ. Nothing was changed.'); process.exit(1); }
    try { setPassphrase(a); } catch (e) { console.error(`${(e as Error).message} Nothing was changed.`); process.exit(1); }
    console.log(`Passphrase set. Only a salted hash is stored, in ${signinDir()} (readable only by you).`); break;
  }
  case 'open': {
    const m = Math.min(60, Math.max(1, Number(arg ?? 10) || 10)); openRegistration(m);
    console.log(`Registration is open for ${m} minutes: connect PhotoBridge in ChatGPT now. It closes by itself.`); break;
  }
  case 'close': closeRegistration(); console.log('Registration is closed.'); break;
  case 'forget': forgetClients(); console.log('Every registered connector is removed. To use ChatGPT again: pnpm signin open, then remove and re-add the PhotoBridge connector in ChatGPT.'); break;
  case 'status': {
    const until = registrationOpenUntil(), c = loadClients();
    console.log(`Passphrase: ${hasPassphrase() ? 'set' : 'NOT set (pnpm signin passphrase)'}\nRegistration: ${until > Date.now() ? `open until ${new Date(until).toLocaleTimeString()}` : 'closed'}\nRegistered connectors: ${c.size}${[...c].map(([id, v]) => `\n  ${id.slice(0, 8)}…  registered ${v.registeredAt ? new Date(v.registeredAt).toLocaleString() : '(date not kept)'}`).join('')}`); break;
  }
  default: console.error('Usage: pnpm signin passphrase | open [minutes] | close | forget | status'); process.exit(1);
}
