import { readFileSync, writeFileSync } from "node:fs";
import { constants, createCipheriv, createDecipheriv, privateDecrypt, publicEncrypt, randomBytes } from "node:crypto";

const [action, keyPath, inputPath, outputPath] = process.argv.slice(2);
const rsa = { key: readFileSync(keyPath), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" };
if (action === "backup") {
    const key = randomBytes(32), iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const plain = JSON.stringify({ keystore: readFileSync(inputPath).toString("base64"), password: process.env.LECODES_ANDROID_KEYSTORE_PASSWORD });
    const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    const data = [publicEncrypt(rsa, key), iv, cipher.getAuthTag(), encrypted];
    writeFileSync(outputPath, JSON.stringify(data.map(part => part.toString("base64"))));
} else if (action === "restore") {
    const [wrapped, iv, tag, ciphertext] = JSON.parse(readFileSync(inputPath, "utf8")).map(part => Buffer.from(part, "base64"));
    const cipher = createDecipheriv("aes-256-gcm", privateDecrypt(rsa, wrapped), iv);
    cipher.setAuthTag(tag);
    const plain = JSON.parse(Buffer.concat([cipher.update(ciphertext), cipher.final()]).toString());
    writeFileSync(outputPath, Buffer.from(plain.keystore, "base64"), { mode: 0o600, flag: "wx" });
    writeFileSync(outputPath + ".password", plain.password, { mode: 0o600, flag: "wx" });
} else throw new Error("Expected backup or restore");
