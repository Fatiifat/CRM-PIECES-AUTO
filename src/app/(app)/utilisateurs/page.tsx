import { changerMotDePasse } from "@/app/actions/auth";
import {
  changerActifAction,
  changerRoleAction,
  creerUtilisateurAction,
  reinitialiserMotDePasseAction,
} from "@/app/actions/utilisateurs";
import { Champ, Messages } from "@/components/ui";
import { exigerUtilisateur } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import Link from "next/link";
import { listerUtilisateurs, ROLES, type Role } from "@/services/utilisateurs";

export default async function PageUtilisateurs({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  const moi = await exigerUtilisateur();
  const { erreur, ok } = await searchParams;
  const estAdmin = moi.role === "ADMIN";
  const utilisateurs = estAdmin ? await listerUtilisateurs() : [];

  return (
    <div className="max-w-5xl space-y-6">
      <h1>{estAdmin ? "Utilisateurs" : "Mon compte"}</h1>
      <Messages erreur={erreur} ok={ok} />

      {estAdmin && (
        <>
          <Link href="/journal" className="btn-secondaire w-fit">
            Journal des actions
          </Link>
          <form action={creerUtilisateurAction} className="carte space-y-3">
            <h2>Nouveau compte vendeur</h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <Champ label="Nom" name="nom" required />
              <Champ label="Email (identifiant)" name="email" type="email" required />
              <Champ label="Mot de passe (8 car. min.)" name="motDePasse" type="password" required />
              <label className="block">
                <span className="label">Rôle</span>
                <select name="role" defaultValue="VENDEUR" className="input">
                  <option value="VENDEUR">Vendeur</option>
                  <option value="ADMIN">Administrateur</option>
                </select>
              </label>
            </div>
            <button className="btn-primaire">Créer le compte</button>
          </form>

          <section className="carte overflow-x-auto p-0">
            <table className="tableau">
              <thead>
                <tr>
                  <th>Nom</th>
                  <th>Email</th>
                  <th>Rôle</th>
                  <th>Créé le</th>
                  <th>Réinitialiser le mot de passe</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {utilisateurs.map((u) => {
                  const soiMeme = u.id === moi.id;
                  const autreRole: Role = u.role === "ADMIN" ? "VENDEUR" : "ADMIN";
                  return (
                    <tr key={u.id} className={u.actif ? "" : "text-slate-400"}>
                      <td className="font-medium">
                        {u.nom} {soiMeme && <span className="text-xs text-slate-500">(vous)</span>}
                        {!u.actif && <span className="ml-2 rounded bg-slate-200 px-1.5 text-xs">désactivé</span>}
                      </td>
                      <td>{u.email}</td>
                      <td>
                        {ROLES[u.role as Role] ?? u.role}
                        {!soiMeme && u.actif && (
                          <form action={changerRoleAction.bind(null, u.id, autreRole)} className="inline">
                            <button className="ml-2 text-xs text-marine-600 hover:text-orange-600 hover:underline">
                              → {ROLES[autreRole]}
                            </button>
                          </form>
                        )}
                      </td>
                      <td>{formatDate(u.createdAt)}</td>
                      <td>
                        {u.actif && (
                          <form action={reinitialiserMotDePasseAction.bind(null, u.id)} className="flex gap-1">
                            <input name="motDePasse" type="password" placeholder="Nouveau" required minLength={8} className="input py-1" />
                            <button className="btn-secondaire py-1">OK</button>
                          </form>
                        )}
                      </td>
                      <td className="text-right">
                        {!soiMeme && (
                          <form action={changerActifAction.bind(null, u.id, !u.actif)}>
                            <button className={`text-xs hover:underline ${u.actif ? "text-red-600" : "text-emerald-700"}`}>
                              {u.actif ? "Désactiver" : "Réactiver"}
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      )}

      <form action={changerMotDePasse.bind(null, "/utilisateurs")} className="carte max-w-xl space-y-3">
        <h2>Changer mon mot de passe</h2>
        <Champ label="Mot de passe actuel" name="ancien" type="password" required />
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ label="Nouveau (8 car. min.)" name="nouveau" type="password" required />
          <Champ label="Confirmation" name="confirmation" type="password" required />
        </div>
        <button className="btn-secondaire">Changer le mot de passe</button>
      </form>
    </div>
  );
}
