/**
 * Common or weak passwords (D61), lower case. A password is refused when it equals one of these, or when its word part
 * is one of them once the digits and symbols around it are taken off and look-alike characters are read as letters
 * (`P@ssw0rd2026!`, `Innovo2026!`, `Welcome@2026`). Bundled on purpose: the server may have no internet access.
 */
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  // Number and keyboard runs.
  '123456', '1234567', '12345678', '123456789', '1234567890', '12345678910', '123456789012', '111111', '000000',
  '123123', '654321', '112233', '121212', '123321', '666666', '777777', '888888', '987654321', '1q2w3e4r', '1q2w3e4r5t',
  '1qaz2wsx', 'q1w2e3r4', 'zaq12wsx', 'abc123', 'qwerty123', 'password1', 'password123',
  'qwerty', 'qwert', 'qwertz', 'qwertyui', 'qwertyuiop', 'qwe', 'qweasd', 'qweasdzxc', 'asdf', 'asdfg', 'asdfgh',
  'asdfghjkl', 'zxcv', 'zxcvb', 'zxcvbn', 'zxcvbnm', 'qazwsx', 'qazwsxedc', 'azerty', 'abc', 'abcd', 'abcde', 'abcdef',
  'abcdefg', 'abcdefgh', 'abcdefghi', 'abcdefghij', 'aaa', 'aaaa', 'aaaaaa', 'xxx', 'xxxx', 'zzz',
  // The password words.
  'password', 'passwort', 'passwd', 'pass', 'passw', 'passcode', 'passphrase', 'mypassword', 'newpassword',
  'oldpassword', 'yourpassword', 'thepassword', 'passwordpassword', 'mypass', 'nopassword', 'pwd', 'secret',
  'topsecret', 'secure', 'security', 'private', 'changeme', 'changeit', 'default', 'letmein', 'openup', 'opensesame',
  'access', 'login', 'logon', 'signin', 'welcome', 'welcomeback', 'hello', 'helloworld', 'hithere', 'goodmorning',
  'whatever', 'nothing', 'anything', 'trustno', 'trustnoone', 'iloveyou', 'loveyou', 'love', 'lovely', 'freedom',
  // Roles and system words.
  'admin', 'administrator', 'root', 'superuser', 'sysadmin', 'user', 'username', 'guest', 'master', 'test', 'tester',
  'testing', 'temp', 'temporary', 'demo', 'sample', 'example', 'system', 'server', 'network', 'computer', 'internet',
  'windows', 'microsoft', 'office', 'outlook', 'google', 'apple', 'samsung', 'iphone', 'android', 'oracle', 'sql',
  // The company and the work.
  'innovo', 'innovogroup', 'innovogrp', 'innovo group', 'submittal', 'submittals', 'construction', 'project',
  'projects', 'engineer', 'engineering', 'manager', 'technical', 'building', 'contractor', 'consultant', 'company',
  'business', 'drawing', 'drawings', 'material', 'materials', 'egypt', 'cairo', 'dubai', 'riyadh', 'saudi', 'london',
  // Calendar words.
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november',
  'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'spring', 'summer',
  'autumn', 'winter',
  // Popular words and names of the public breach lists.
  'princess', 'sunshine', 'monkey', 'dragon', 'football', 'baseball', 'soccer', 'basketball', 'superman', 'batman',
  'spiderman', 'starwars', 'pokemon', 'naruto', 'ninja', 'shadow', 'hunter', 'ranger', 'buster', 'killer', 'charlie',
  'michael', 'jordan', 'jennifer', 'george', 'harley', 'thomas', 'robert', 'daniel', 'andrew', 'joshua', 'matthew',
  'jessica', 'ashley', 'michelle', 'mustang', 'ferrari', 'corvette', 'liverpool', 'chelsea', 'arsenal', 'barcelona',
  'realmadrid', 'manchester', 'cheese', 'coffee', 'chocolate', 'flower', 'family', 'friends', 'blessed', 'jesus',
  'allah', 'bismillah', 'mohamed', 'mohammed', 'muhammad', 'ahmed', 'mahmoud', 'mostafa', 'omar', 'youssef',
  'fatima', 'mariam', 'sarah', 'cookie', 'banana', 'orange', 'purple', 'silver', 'golden', 'diamond', 'tigger',
  'pepper', 'ginger', 'maggie', 'hannah', 'summer', 'computer', 'matrix', 'phoenix', 'legend', 'qwertyuiop',
]);
