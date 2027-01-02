/** Files that may hold real keys. They never go to GitHub, and their contents never go to the AI. */
const PRIVATE_FILE =
  /(^|\/)(\.env(\.(?!example$|sample$|template$)[^/]*)?|id_rsa|id_ed25519|[^/]+\.(pem|p12|pfx)|\.git|\.git\/.*)$/i;

export const isPrivateFile = (path: string) => PRIVATE_FILE.test(path);

/** The setting names in an .env file, without their values. */
export const settingNames = (content: string) =>
  [...content.matchAll(/^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)[ \t]*=/gm)].map((match) => match[1]);
