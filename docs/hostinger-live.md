# Commander serveri na Hostinger VPS-u

> **Arhivsko uputstvo za VPS od 21. 11. 2026.** Produkcija sada koristi
> Vercel funkcije `/api/ws` i `/api/account` na domenu igre i PostgreSQL.
> Za trenutnu konfiguraciju i proveru servisa pogledaj [deployment.md](deployment.md).

## Šta je postavljeno

| | |
| --- | --- |
| VPS | KVM 2 (2 jezgra, 8 GB memorije, 100 GB diska), ID `2181042` |
| Lokacija | Düsseldorf |
| Sistem | Ubuntu 24.04 with Docker |
| Ime servera | `srv2181042.hstgr.cloud` (IP `2.24.150.29`) |
| Adresa za sobe | `wss://srv2181042.hstgr.cloud/api/ws` |
| Adresa za naloge | `https://www.mtgpod.xyz/api/account` (Vercel prosleđuje na VPS) |
| Provera zdravlja | sobe: `https://srv2181042.hstgr.cloud/api/ws`; nalozi: `https://www.mtgpod.xyz/api/account?action=session` |
| Docker projekat | `commander-live` (Hostinger Docker upravljač) |
| Verzija servera | komit `bfb172daff0fc0a7461df9d5fca6082946a2df5f` |
| Zaštitni zid | `commander-live`: dozvoljeni samo portovi 22, 80 i 443 |
| Rezervne kopije VPS-a | nedeljne, uključene pri podešavanju |

Root lozinka VPS-a je nasumično generisana pri podešavanju i nikome nije
prikazana. Ako ti zatreba SSH, postavi novu lozinku ili SSH ključ u hPanel-u.
Za sve iz ovog uputstva SSH nije potreban.

## Šta gde radi

| Deo | Gde |
| --- | --- |
| Stranica igre (`index.html`, `src/`, `assets/`) | Vercel, bez promene |
| Solo igra i AI | pregledač igrača, bez promene |
| **Live sobe (WebSocket)** | **Hostinger VPS** |
| **Skladište soba** | **Redis na istom VPS-u** |
| **Nalozi i sačuvane partije (`/api/account`)** | **Hostinger VPS** |
| **Baza naloga** | **PostgreSQL na istom VPS-u** |

Link za poziv, adresa stranice i identitet mesta za stolom su isti kao pre.
Za sobe se pregledač povezuje direktno na VPS; ta adresa je upisana u
`src/live-config.js`. Za naloge pregledač i dalje zove sopstvenu adresu
stranice (`/api/account`), a Vercel taj zahtev prosleđuje na VPS (`rewrites` u
`vercel.json`). Zato kolačić prijave ostaje vezan za `www.mtgpod.xyz`.

Na VPS-u radi šest kontejnera:

- `live`: server soba, isti kod kao `api/ws.js`, bez root prava. Koristi
  standardnu sliku `node:22-alpine` i pri prvom startu preuzima svoje fajlove
  iz ovog repozitorijuma na tačno zadatom komitu (`deploy/hostinger/bootstrap.sh`).
  Fajlovi ostaju sačuvani, pa restart ne zavisi od mreže.
- `redis`: skladište soba, nedostupno spolja. Sobe same ističu posle 24 sata;
  otvorene sobe preživljavaju restart.
- `accounts`: servis za naloge, isti kod kao `api/account.js`, pokrenut na isti
  način kao `live`.
- `postgres`: baza naloga, nedostupna spolja. Lozinka baze se pravi na samom
  serveru pri prvom startu i nigde nije zapisana van njega: nema je u
  repozitorijumu, u promenljivama projekta ni u ovom uputstvu.
- `backup`: na svaka 24 sata pravi kopiju baze naloga i čuva poslednjih 14.
- `caddy`: HTTPS. Sam izdaje i obnavlja sertifikat.

Sve se samo podiže posle restarta VPS-a.

### Nalozi kreću od nule

Staro skladište naloga nije bilo dostupno, pa stari nalozi, sačuvane partije i
biblioteke špilova nisu preneti. Baza je puštena prazna 21. 11. 2026. i igrači
se registruju ponovo. Ako se stari podaci ikad izvezu, ne mogu se samo dodati:
postojeći alat za uvoz (`scripts/import-redis.mjs`) traži praznu bazu.

Šta se dobilo:

- Veza više nema ograničenje trajanja. Na Vercel-u funkcija živi najviše 300
  sekundi (`vercel.json`), pa se veza posle toga morala ponovo uspostaviti.
- Sobe ne zavise od kvote spoljnog skladišta.
- Server proverava svaku vezu na 30 sekundi, pa igrač čiji je laptop zaspao
  bude označen kao odsutan umesto da ostane „povezan".

Šta je isto kao pre: partiju vodi pregledač domaćina. Ako domaćin zatvori ili
osveži karticu, partija je izgubljena.

## Šta je provereno pri puštanju

- Sa samog servera, kroz javno ime i sertifikat: zdravlje, čitanje sa stranice
  igre, soba sa dva igrača, odbijanje tuđeg sajta, odlazak igrača (8 od 8).
- Na `https://www.mtgpod.xyz` u pravom pregledaču: na početnoj strani piše
  „Live rooms online"; domaćin otvara sobu, gost ulazi preko linka za poziv,
  oba su povezana preko `wss://srv2181042.hstgr.cloud/api/ws`.
- Posle uključenja zaštitnog zida server i dalje odgovara, a HTTP se
  preusmerava na HTTPS.
- Nalozi, sa samog servera kroz javno ime (12 od 12): registracija, kolačić
  (HttpOnly, Secure, SameSite=Lax), sesija, odjava, pogrešna i ispravna
  lozinka, odbijanje zahteva sa tuđeg sajta.
- Nalozi kroz `https://www.mtgpod.xyz` (12 od 12), i u pravom pregledaču:
  registracija sa stranice, kolačić vezan za `www.mtgpod.xyz`, prijava
  preživi osvežavanje strane, odjava. Probni nalozi su posle toga obrisani.

Nije rađen test opterećenja, pa nema obećanja o broju igrača. U mirovanju
kontejneri troše oko 100 MB memorije od 8 GB.

## Stolovi koje vodi server

Bez dodatnog podešavanja partiju vodi pregledač domaćina, kao i do sada. Kad se
u projektu postavi `LIVE_MAX_TABLES` (na primer `4`), server može i sam da vodi
partije: tada u meniju igre postoji „Open tables", igrač može da preuzme mesto
bota usred partije, a gašenje bilo čije kartice ne prekida igru.

- Svaka partija radi u svojoj niti. Izmereno: oko 350 MB po stolu, do 900 MB
  kad je za stolom uvezen špil. Četiri stola na ovom VPS-u od 8 GB imaju mesta.
- Pri prvom startu server preuzima i pravila igre (oko 100 MB iz `src/`).
  Prvi start zato traje duže.
- Partija se čuva u skladištu soba na početku svakog poteza. Posle restarta
  nastavlja odatle kad se neko od igrača vrati.
- Izmena pravila ili karata u `src/` tada traži i novu verziju servera, ne samo
  stranice.
- Stranica mora da zna adresu ovog servera (`COMMANDER_LIVE_ORIGIN`). Dok sobe
  služi Vercel, javnih stolova nema i meni ih ne prikazuje.

Ovo nije pušteno na VPS. Provereno je lokalno: testovi
`tests/server-tables.test.mjs` i partija u pregledaču.

## Nova verzija servera

Server treba ažurirati samo kad se menja `api/ws.js`, `api/account.js`,
`server/` ili `logic.js`.
Izmene stranice (dizajn, karte, pravila u pregledaču) idu samo na Vercel, kao i
do sada, i server ih ne primećuje.

Ažuriranje je promena jedne vrednosti: `LIVE_REVISION` postaje puni SHA novog
komita sa `main`.

U hPanel-u se projekat `commander-live` vidi u Docker upravljaču VPS-a; tamo se
menja promenljiva `LIVE_REVISION` i projekat ponovo postavlja. Tačan izgled tog
ekrana nije proveravan. Isti korak kroz API jeste isproban (operacija
`vps_docker_create`; isto ime projekta zamenjuje postojeći):

```
content:      https://raw.githubusercontent.com/tuitamogamer-gpt/mtg-commander-simulator/<SHA>/deploy/hostinger/docker-compose.remote.yml
environment:  LIVE_REVISION=<SHA>
              LIVE_DOMAIN=srv2181042.hstgr.cloud
              LIVE_ALLOWED_ORIGINS=https://www.mtgpod.xyz,https://mtgpod.xyz
```

Docker upravljač samo preuzima slike i ne gradi ih, zato se koristi
`docker-compose.remote.yml`, a ne `docker-compose.yml`. Sadržaj fajla treba
dati kao adresu, kao gore: zahtev sa celim fajlom u telu odbija Hostinger-ov
zaštitni sloj.

Šta igrači vide tokom ažuriranja (izmereno u probi): veza se zatvori sa porukom
da se servis restartuje, stranica se sama ponovo poveže posle oko 1,5 sekunde,
a soba je pauzirana jer su sva mesta zabeležena kao odsutna. Domaćin nastavlja
partiju kad se svi vrate. Prvi start nove verzije traje manje od minuta
(preuzimanje fajlova i zavisnosti).

### Provera posle ažuriranja

Projekat `commander-live-check` su dve jednokratne provere. Jedna odigra sobu
sa dva igrača kroz javno ime servera. Druga registruje probni nalog, prijavi ga
i odjavi, pa ga obriše iz baze. Obe se pokrenu i stanu, zato projekat u Docker
upravljaču stoji kao zaustavljen; to je očekivano. Posle ažuriranja ga pusti
ponovo sa novim SHA:

```
content:      https://raw.githubusercontent.com/tuitamogamer-gpt/mtg-commander-simulator/<SHA>/deploy/hostinger/docker-compose.check.yml
environment:  LIVE_REVISION=<SHA>
              LIVE_DOMAIN=srv2181042.hstgr.cloud
              LIVE_PAGE_ORIGIN=https://www.mtgpod.xyz
```

U dnevniku projekta treba da stoji `All 8 checks passed` (sobe) i
`All 12 checks passed` (nalozi), a na kraju `Accounts: N (synthetic: 0)`, gde
je N broj pravih naloga. Ako kontejner završi sa kodom 1, dnevnik kaže koja
provera je pala.

Iste provere sa bilo kog računara, iz kopije repozitorijuma:

```sh
npm ci
npm run live:smoke -- https://srv2181042.hstgr.cloud --origin https://www.mtgpod.xyz
npm run accounts:smoke -- https://www.mtgpod.xyz
```

Provera naloga spolja ostavlja jedan probni nalog (adresa se završava na
`@example.invalid`). Sledeće puštanje projekta `commander-live-check` ga briše;
alat za čišćenje dira samo takve naloge.

## Prelazak na `live.mtgpod.xyz`

Trenutna adresa je Hostinger-ovo ime servera. Radi, ali je vezana za ovaj VPS.
Sopstveni poddomen omogućava da se server kasnije preseli bez izmene stranice.
DNS za `mtgpod.xyz` je kod GoDaddy-ja (`domaincontrol.com`), ne kod Hostinger-a.

1. Kod GoDaddy-ja dodaj `A` zapis: `live` → `2.24.150.29`.
2. Sačekaj da se proširi: `dig +short live.mtgpod.xyz` treba da vrati tu adresu.
3. Ponovo postavi projekat `commander-live` sa oba imena, da stara adresa radi
   dok se stranica ne prebaci (ovakav zapis sa dva imena je proveren kao
   ispravan za Caddy, ali nije pušten na serveru):
   `LIVE_DOMAIN=live.mtgpod.xyz, srv2181042.hstgr.cloud`
4. Proveri `https://live.mtgpod.xyz/api/ws`.
5. Promeni adresu u stranici i pošalji na `main`:
   ```sh
   COMMANDER_LIVE_ORIGIN=https://live.mtgpod.xyz node scripts/build-live-config.mjs
   git commit -am "Commander Live rooms are served from live.mtgpod.xyz" && git push
   ```
   U istom komitu promeni i odredište u `vercel.json` (`rewrites`) na
   `https://live.mtgpod.xyz/api/account`. Test proverava da sobe i nalozi
   pokazuju na isti server.
6. Posle dan-dva (dok istekne najstarija soba) vrati `LIVE_DOMAIN` samo na novo
   ime.

## Baza naloga

Ovo su trajni podaci igrača, za razliku od soba.

- **Kopije.** Kontejner `backup` svakog dana upiše kopiju baze u volumen
  `commander-live_postgres-backups` i čuva poslednjih 14. One štite od loše
  izmene podataka. Od kvara diska štite nedeljne kopije celog VPS-a. Kopija van
  Hostinger-a ne postoji.
- **Vraćanje iz kopije** traži SSH pristup serveru (`gunzip` kopije, pa `psql`
  u kontejneru `postgres`). Nije isprobano na ovom serveru.
- **Brisanje projekta `commander-live` u Docker upravljaču briše i volumene**,
  dakle i bazu naloga i njene kopije. Zaustavljanje i ponovno postavljanje ih
  čuvaju.
- **Broj naloga** ispisuje provera posle ažuriranja (`Accounts: N`). Ne ispisuje
  ni imena ni adrese.
- Nema potvrde e-pošte, promene lozinke ni brisanja naloga kroz sajt, kao ni
  pre. Brisanje naloga na zahtev igrača traži SSH i ručni upit nad bazom.

## Vraćanje na staro

**Sobe.** Stranica se vraća na sopstvenu adresu (`/api/ws` na Vercel-u) na jedan
od dva načina:

- vrati komit koji je upisao adresu u `src/live-config.js`, ili
- na Vercel-u postavi `COMMANDER_LIVE_ORIGIN` na praznu vrednost i pokreni novi
  deploy.

**Nalozi.** Vrati komit koji je dodao `rewrites` u `vercel.json` i
`api/account.js` u `.vercelignore`. Tada ih ponovo služi Vercel funkcija sa
svojim starim skladištem.

Pažnja: 21. 11. 2026. ni Live ni nalozi na Vercel-u nisu radili (skladište je
vraćalo grešku), pa vraćanje samo po sebi ne vraća ni multiplejer ni naloge.
Sobe otvorene na VPS-u i nalozi napravljeni na VPS-u ne prelaze nazad.

## Kad nešto ne radi

| Pojava | Prvo proveri |
| --- | --- |
| Na sajtu piše da Live nije dostupan | `https://srv2181042.hstgr.cloud/api/ws`; zatim stanje projekta u Docker upravljaču |
| Prijava ne radi | `https://www.mtgpod.xyz/api/account?action=session` treba da vrati `ok: true`; ako ne, isto na `https://srv2181042.hstgr.cloud/api/account?action=session` pokazuje da li je kvar na VPS-u ili u prosleđivanju |
| Nalozi vraćaju „Request origin is not allowed" | adresa stranice nije u `LIVE_ALLOWED_ORIGINS` (ista lista važi za sobe i naloge) |
| `accounts` se stalno restartuje | dnevnik projekta: baza nije dostupna ili je lista adresa neispravna |
| `live` se stalno restartuje | dnevnik projekta: neispravna adresa u `LIVE_ALLOWED_ORIGINS`, pogrešan `LIVE_REVISION`, ili GitHub nije bio dostupan pri prvom startu nove verzije |
| Projekat stane na „No such image" | postavljen je `docker-compose.yml` umesto `docker-compose.remote.yml` |
| Zahtev ka API-ju vraća 403 | sadržaj fajla je poslat u telu zahteva; pošalji adresu fajla |
| Zdravlje radi, a soba ne može da se otvori sa sajta | adresa stranice nije u `LIVE_ALLOWED_ORIGINS` |
| Sertifikat se ne izdaje posle promene imena | DNS zapis još ne pokazuje na VPS, ili port 80/443 nije dozvoljen u zaštitnom zidu |
| Novi igrači dobijaju odbijanje, postojeći igraju | dostignut `LIVE_MAX_CONNECTIONS` (400); dodaj veću vrednost u promenljive projekta |
| Soba „ne postoji ili je istekla" | prošla su 24 sata bez izmena, ili je projekat obrisan zajedno sa volumenima |
| Provera sa servera javlja `ECONNREFUSED 127.0.1.1` | pušten je stari `docker-compose.check.yml`; koristi onaj sa `main` |

Nadzor: bilo koji servis za proveru dostupnosti može da gađa adresu za proveru
zdravlja i traži HTTP 200. Odgovor je 200 samo kad server dohvata svoje
skladište. Nadzor trenutno nije podešen.

Rezervne kopije soba nisu potrebne: sobe su privremene. Kopije baze naloga su
opisane iznad. Dnevnici se sami rotiraju (10 MB × 5 po servisu).

## Drugi način: sa SSH pristupom

Na serveru na kom imaš SSH i želiš da gradiš sliku iz kopije repozitorijuma
(na primer drugi VPS, ili isti posle postavljanja root lozinke):

```sh
git clone https://github.com/tuitamogamer-gpt/mtg-commander-simulator.git /opt/commander
cd /opt/commander/deploy/hostinger
cp env.example .env && chmod 600 .env && nano .env
docker compose up -d --build
```

Ažuriranje je tada `sh /opt/commander/deploy/hostinger/update.sh`. Ne pokreći
oba načina na istom serveru: oba traže portove 80 i 443.

## Šta ovo ne rešava

- **Stari nalozi.** Nisu preneti; vidi „Nalozi kreću od nule".
- **Gubitak partije kad domaćin zatvori karticu.** Server čuva sobu i poglede
  igrača, ne celu partiju.
- **Zaštita od varanja.** Domaćinov pregledač vodi partiju; Live je namenjen
  stolovima kojima veruješ.
