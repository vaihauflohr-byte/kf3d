# kf3d.ka-ilei.com : l'appli KF 3D du téléphone

La liste des porte-clés à imprimer, avec leurs images et deux cases, « En cours » et « Imprimé ». Une case cochée change la
colonne « Statut Production » du tableur de suivi. C'est la même liste que l'appli « Porte-clés imprimés » du PC.

**Aucune commande, aucun client et aucun code ne sont dans ces fichiers.** La liste ne s'ouvre qu'avec un code d'accès,
vérifié par le script du tableur (« Assistant KF 3D - lien avec le sheet »).

## Ouvrir l'appli sur un téléphone

1. Sur le PC, dans l'appli « Porte-clés imprimés », cliquer sur « Afficher le code à scanner ».
2. Viser le carré avec l'appareil photo du téléphone.
3. Pour avoir l'icône : sur iPhone, Partager puis « Sur l'écran d'accueil » ; sur Android, « Installer l'appli » en bas de la page.

Téléphone perdu ou prêté : « Oublier ce téléphone » en bas de la page. Pour refuser tous les anciens téléphones : effacer
`com_auto\cle_appli.json` dans le dossier `visuels` du PC ; un nouveau code est fabriqué dans les trois minutes.

## Les fichiers

- `index.html`, `style.css`, `appli.js` : la page. Rien à compiler.
- `sw.js` : l'appli s'ouvre sans réseau. **Changer `VERSION` à chaque mise à jour.**
- `CNAME` : l'adresse du site. Chez OVH, dans la zone DNS de ka-ilei.com, `kf3d` pointe (CNAME) vers `vaihauflohr-byte.github.io.`
  (ajouté le 23/12/2026).
- Les photos sont envoyées par le PC (`com_auto.py`), en petit, dans une feuille Google à part.
