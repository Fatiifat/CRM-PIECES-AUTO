// Lance le CRM en HTTPS sur le réseau local, pour l'utiliser depuis un téléphone
// (la caméra du téléphone n'est autorisée par les navigateurs qu'en https://).
//
// Usage : npm run build   (une fois après chaque modification)
//         npm run start:reseau
//
// Le certificat est auto-signé : au premier accès, le téléphone affiche un avertissement
// « connexion non privée » → Paramètres avancés → Continuer vers le site.
// Si l'adresse IP du PC change, supprimer le dossier certificats/ pour le régénérer.
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import next from "next";
import selfsigned from "selfsigned";

const PORT = Number(process.env.PORT_HTTPS ?? 3443);
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dossierCert = path.join(racine, "certificats");
const fichierCle = path.join(dossierCert, "cle.pem");
const fichierCert = path.join(dossierCert, "certificat.pem");

const adressesIp = Object.values(os.networkInterfaces())
  .flat()
  .filter((i) => i && i.family === "IPv4" && !i.internal)
  .map((i) => i.address);

if (!fs.existsSync(fichierCle) || !fs.existsSync(fichierCert)) {
  console.log("Création du certificat HTTPS local…");
  const certificat = selfsigned.generate([{ name: "commonName", value: "CRM Pieces Auto (local)" }], {
    days: 825,
    keySize: 2048,
    algorithm: "sha256",
    extensions: [
      {
        name: "subjectAltName",
        altNames: [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
          ...adressesIp.map((ip) => ({ type: 7, ip })),
        ],
      },
    ],
  });
  fs.mkdirSync(dossierCert, { recursive: true });
  fs.writeFileSync(fichierCle, certificat.private);
  fs.writeFileSync(fichierCert, certificat.cert);
}

process.env.NODE_ENV = "production";
const app = next({ dev: false, dir: racine });
const traiter = app.getRequestHandler();
await app.prepare();

https
  .createServer({ key: fs.readFileSync(fichierCle), cert: fs.readFileSync(fichierCert) }, (req, res) => traiter(req, res))
  .listen(PORT, "0.0.0.0", () => {
    console.log("\nCRM accessible en HTTPS :");
    console.log(`  Sur ce PC         : https://localhost:${PORT}`);
    for (const ip of adressesIp) console.log(`  Depuis le téléphone (même Wi-Fi) : https://${ip}:${PORT}`);
    console.log("\nAu premier accès : avertissement de sécurité → « Paramètres avancés » → « Continuer ».");
  });
