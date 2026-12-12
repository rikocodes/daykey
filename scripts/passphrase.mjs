import readline from 'node:readline'
import { Writable } from 'node:stream'

/** Ask in the terminal without showing what is typed. */
export function askHidden(question) {
  if (!process.stdin.isTTY) throw new Error('Run this in a terminal: it asks for your passphrase.')
  return new Promise((resolve) => {
    process.stdout.write(question)
    const quiet = new Writable({ write: (_chunk, _encoding, done) => done() })
    const rl = readline.createInterface({ input: process.stdin, output: quiet, terminal: true })
    rl.question('', (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer)
    })
  })
}
