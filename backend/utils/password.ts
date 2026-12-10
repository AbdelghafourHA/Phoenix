// The password rules, in ONE place (registration, reset, change, admin edit).
// Following the current NIST advice: a decent length and no common passwords
// matter more than forcing symbols.

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;

// Passwords seen in almost every leaked list (plus the Algerian / French /
// Arabic favourites). Compared in lowercase.
const COMMON = new Set(
  `12345678 123456789 1234567890 12345678910 87654321 987654321 11111111 00000000 
  12341234 11223344 1q2w3e4r 1qaz2wsx 1q2w3e4r5t qwertyui qwertyuiop azertyui azertyuiop 
  azerty123 azerty1234 qwerty123 qwerty1234 qwerty12 password password1 password12 password123 
  password1234 passw0rd p@ssw0rd p@ssword motdepasse motdepasse1 motdepasse123 mot2passe 
  abcd1234 abc12345 abcdefgh abcd12345 iloveyou iloveyou1 letmein123 welcome1 welcome123 
  admin123 admin1234 administrator superadmin azerty12 bismillah allahuakbar mohamed123 
  mohammed123 ahmed123 algerie123 algeria123 dz123456 dzair123 algerie16 mazarine 
  football1 football123 barcelona1 realmadrid1 monkey123 dragon123 master123 sunshine1 
  princess1 trustno1 changeme changeme1 phoenixmall phoenix123 phoenixmall1 phoenixmall123 
  0123456789 0987654321 01234567 123123123 123321123 555555555 666666666 777777777 888888888 
  999999999 000000000 147258369 159753456 123456a123 a1234567 aa123456 aa123456789 
  zaq12wsx qazwsxedc 1qazxsw2 q1w2e3r4 q1w2e3r4t5 asdfghjk asdfghjkl zxcvbnm1 zxcvbnm123 
  loveyou123 whatever1 starwars1 superman1 batman123 charlie123 jordan123 michael123 
  jennifer1 hunter123 shadow123 summer123 winter123 spring123 autumn123 soleil123 
  doudou123 bonjour123 salut123 salam123 salam1234 salamalaykum`
    .split(/\s+/)
    .filter(Boolean)
);

const isOneRepeatedCharacter = (value: string): boolean =>
  new Set(value).size === 1;

// "12345678", "abcdefgh", "87654321"...: every character is the previous one +1 or -1
const isStraightSequence = (value: string): boolean => {
  if (value.length < 6) return false;
  const codes = [...value.toLowerCase()].map((c) => c.charCodeAt(0));
  const step = codes[1] - codes[0];
  if (Math.abs(step) !== 1) return false;
  return codes.every((code, i) => i === 0 || code - codes[i - 1] === step);
};

// Returns the English message of the FIRST problem, or null when the password is fine.
// `context` = things the password must not simply repeat.
export const passwordProblem = (
  password: string,
  context: { email?: string; name?: string } = {}
): string | null => {
  if (password.length < PASSWORD_MIN) {
    return `Password must be at least ${PASSWORD_MIN} characters`;
  }
  if (
    password.length > PASSWORD_MAX ||
    // bcrypt only reads the first 72 bytes: longer passwords would be silently cut
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return "Password is too long";
  }

  const lower = password.toLowerCase();

  if (
    COMMON.has(lower) ||
    isOneRepeatedCharacter(lower) ||
    isStraightSequence(lower)
  ) {
    return "This password is too common. Choose a less predictable one";
  }

  const email = context.email?.trim().toLowerCase();
  if (email) {
    const localPart = email.split("@")[0];
    if (lower === email || (localPart.length >= 4 && lower === localPart)) {
      return "Password must not be your email";
    }
  }

  const name = context.name?.trim().toLowerCase();
  if (name && name.length >= 4 && lower === name) {
    return "Password must not be your name";
  }

  return null;
};
