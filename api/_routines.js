// The Routines page text, locked because this repository is public and the text is personal.
// Only the server can unlock it, using HELENE_SCRIPT_SECRET. If that secret changes, lock it again.
//
// To change the text, put it in a file outside this repository and run:
//   HELENE_SCRIPT_SECRET=... node api/_routines.js path/to/routines.md
// then paste the result into LOCKED. In the text, "# " starts a section,
// "## " starts a smaller heading, and "* " starts a list item.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const LOCKED = "6ZVQeMnB25vC4ddyp3RYGvCZRVAsb9G1TcKgHRt+UOqjtIoF6+t1fieENf4twQ8Pg5UbK1DgJGeAQCZC7FDRmbTp+5XuObZdBIGIxKE4xQg2plK1e6vBnSWAaGpeZ+LMxQTaRRcSDSgEVFpJ+hdCGnpRy2BUXFPVqQN+5Lc8fhwTfqjEtKwz6RlqQCPmYBYn7D05CAqGh3SWuop1usmEzKdllZCADHtn4Os6phG7x5RB5Z5DLFG8WlqnWQvOm29YJhQdj8BYyBaHJtJ0zsOSHeCT863GibpNg0rqwKiq4Zl/FIGj4EHrmdpAFTjJnb84/gfAeGvWB+Yvi4uIJ+3HeOa+F21DjDi594c5Qmju/3uxM8B9aXNpXLOLGHriPVKJlNE5mEj56JeDw19ogJZF1Z19l3Sn01VVEi5r/h8TcX7Y+tBnm8CvTic53FZ3ISdFtCdgXM1+gk4+UYH/lnOEmP73qM2fVHLwUemWnvACV8sE60m0mb0x9WoLFyD3c0NwyR7aIaM8MJgYGF88W49WnHYnj+zpwRRJ3CaBV4kROxQKt+pZUOq0VrR5qTbd59drCYn5Ctx0HYyPOXFxGEbRgtLlem1bYQ+g11i8iNypZTW8t15oWrU9cspmDTn9oqahukvTfypqV5bCp5cg3w5JOxmXVzvGjfKlGrVjq4deQUS3B4yiCUFtt5K0fe+HR4MqyZc9mR+d5Asy6RuOuPRfXOUtyrMXRshhgIf/iG1LVxU3pmPE1bXpckUtbcWpIh0gZPjVbMLpvkxqS4h8BrpgVXXIrhtn0zg+gZfigjwo+gx1dh3nIe85tckFLw888Ta8AgKbnicSEkyGu1i7VisN90aZhGM2lZqheBQ9IiEoJdX4buK3gtq3GzbxHmun0wSKR3em3ECjn6cScpKtDgVZZ/ZhPzLuHP2qk7OXe6avbBc7ic/2mimZEsu3hO7FDjUZHTDv6FtR";

const keyFrom = (secret) => createHash("sha256").update(`routines:${secret}`).digest();

export function lock(text, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

// null means the text could not be unlocked.
export function unlock(secret, locked = LOCKED) {
  try {
    const data = Buffer.from(locked, "base64");
    const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), data.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

if (process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(lock(readFileSync(process.argv[2], "utf8").trim(), process.env.HELENE_SCRIPT_SECRET));
}
