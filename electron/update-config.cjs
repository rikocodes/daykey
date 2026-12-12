// Where Daykey looks for new versions, and the keys it trusts.
module.exports = {
  // 'owner/name' of the public GitHub repository that holds releases. Empty: updates are off.
  REPO: 'rikocodes/daykey',
  // Written by `npm run release:key`: the everyday key and the backup key.
  PUBLIC_KEYS: [
    "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA4zdc9SJETFTF/ugev6c5a4Y82QIS9fxkc9XTyWZvsPk=\n-----END PUBLIC KEY-----\n",
    "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEACVLr9dajiFonwwbBWPatqI3NuqrO71PcjDF+cvXUEAg=\n-----END PUBLIC KEY-----\n",
  ],
}
