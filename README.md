# Moostik Combat — serveur de signaling (WebRTC + matchmaking)

Petit serveur **stateless** : il sert juste à ce que deux navigateurs se trouvent et échangent
le handshake WebRTC. Ensuite le jeu tourne en **P2P** (DataChannel) entre les deux joueurs —
le serveur ne voit **aucune** donnée de jeu, donc il reste minuscule et quasi gratuit.

## Protocole (messages JSON)
- `→ {t:"create"}` puis `← {t:"created", code:"K3F9"}` : crée un salon privé, renvoie le code à partager.
- `→ {t:"join", code:"K3F9"}` : rejoint le salon. Les 2 reçoivent `← {t:"matched", host:bool}`.
- `→ {t:"queue"}` : quick-match. `← {t:"queued"}` puis `← {t:"matched", host:bool}` une fois apparié.
- `→ {t:"signal", data:{...}}` : relayé tel quel à l'autre pair (offer / answer / ICE WebRTC).
- `← {t:"peer_left"}` : l'autre a quitté. `← {t:"error", reason:"room_not_found"|"room_full"}`.
- `host=true` = 1er arrivé → c'est lui qui crée l'offre WebRTC.

`GET /health` → `{ok:true,...}` (healthcheck Railway).

## Déployer sur Railway (~2 min)
1. **railway.app** → *New Project* → *Deploy from GitHub repo* (ou *Empty* + `railway up` depuis ce dossier).
   - Si tu pointes le repo : **Root Directory = `signaling/`** (Settings ▸ Source).
2. Railway détecte `package.json` (Nixpacks) → `npm start`. Le `railway.json` fixe le healthcheck `/health`.
3. *Settings ▸ Networking ▸ Generate Domain* → tu obtiens `https://xxx.up.railway.app`.
   - L'URL WebSocket sécurisée pour le jeu = **`wss://xxx.up.railway.app`** (Railway met le TLS tout seul).
4. Donne-moi cette URL `wss://…` : je la colle dans le client (autoload `Net`) et je branche l'écran "Jouer en ligne".

Coût : un serveur de signaling ne fait quasi rien (pas de jeu dedans) → rentre largement dans
le plan Railway à ~5 €/mois (et dort quand personne ne joue).

## Tester en local
```bash
cd signaling && npm install
PORT=8099 node signaling.js   # puis curl http://localhost:8099/health
```

> TURN (relai NAT) : pour du casual "joue avec un ami", STUN public (Google) suffit souvent.
> Si certains réseaux symétriques bloquent le P2P, on ajoutera un TURN managé (Metered/Cloudflare,
> offre gratuite) — voir ONLINE.md.
