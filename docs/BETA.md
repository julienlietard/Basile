# Basile 0.3.0-beta.1 — guide de test

Version de test, pour un autre PC et un autre personnage. La lecture du jeu a été vérifiée sur le
PC de développement, y compris le mode **sans Npcap** (celui qu'aura probablement l'autre PC).

## Nouveau dans la 0.3

- **Sessions de jeu** : temps joué, butin et silver ramassés, valeur de l'équipement porté ;
  banques de guilde ; personnages vus en jeu proposés sur l'accueil.
- **Builds méta** : les builds PvP qui gagnent le plus en ce moment (killboard officiel) et les
  guides PvE/PvP du wiki MetaBattle, avec filtres et recherche ; « Créer un build » en un clic.
- **Artisanat** : simulateur de fabrication et de raffinage (retour, focus, frais, profit).
- **Île** : îles, parcelles, cultures et journal des récoltes valorisé.
- **Monde** : carte des zones, fiche de zone, itinéraire le plus sûr, zones favorites.
- **Activités et guides** : vos propres guides par activité, avec la date de votre dernière
  vérification en jeu, reliés aux builds et aux zones.
- **Sauvegarde automatique** chaque jour (14 jours gardés), restaurable depuis Paramètres.

## 1. Installer

1. Copiez `Basile_0.3.0-beta.1_x64-setup.exe` sur l'autre PC (clé USB, cloud…).
   **Si la 0.2 est déjà installée** : exportez d'abord une sauvegarde (Paramètres → Données), puis
   installez la 0.3 par-dessus. Les données sont gardées et mises à niveau au premier lancement.
2. Lancez-le. L'installeur n'est pas signé : Windows affiche « Windows a protégé votre
   ordinateur ». Cliquez **Informations complémentaires**, puis **Exécuter quand même**.
3. L'installation se fait pour votre compte uniquement, sans droits administrateur. Sous
   Windows 10, l'installeur peut télécharger WebView2 (composant Microsoft) s'il manque.

Les données de Basile restent sur ce PC : `%APPDATA%\app.basile.desktop\basile.db`.

## 2. Premier lancement

1. **Profil** : lancez Albion au moins une fois avec le personnage sur ce PC, puis ouvrez Basile.
   L'accueil propose les personnages trouvés dans les fichiers du jeu : choisissez leur serveur
   dans la liste, puis un clic sur le nom crée le profil.
   Sinon, « Nouveau profil » : nom **exact** du personnage et **son serveur** (Europe, Amériques,
   Asie). Le nom doit être exact : c'est lui qui relie ce que Basile voit en jeu au profil.
2. **Données officielles** : guilde, alliance et fame arrivent seules en quelques secondes,
   puis toutes les 10 minutes.
3. **Catalogue d'objets** : Marché → « Télécharger le catalogue » (environ 42 Mo, une fois).
   Il donne les noms, les visuels et les numéros d'objets utilisés pour lire les banques.

## 3. Activer la lecture du jeu

1. Paramètres → **Capture réseau** → activer.
2. **Sans Npcap** (cas probable) : Windows demande l'autorisation administrateur. Acceptez :
   c'est un petit compagnon de Basile qui lit le trafic du jeu, sans jamais rien envoyer.
   La demande revient à chaque démarrage de Basile tant que la capture est activée.
   Si Windows affiche aussi une alerte du pare-feu pour Basile, autorisez-la (réseaux privés).
3. **Avec Npcap** (facultatif, pour ne plus avoir la demande) : installez Npcap depuis
   npcap.com en cochant « WinPcap API-compatible Mode ». Le jeu peut être déconnecté quelques
   secondes pendant l'installation : c'est normal.
4. Dans le jeu, **changez de zone** : c'est à ce moment que Basile reconnaît le personnage
   (à refaire après chaque démarrage de Basile).

## 4. À vérifier

Cochez au fur et à mesure ; notez l'heure de ce qui ne va pas.

**Tableau de bord**
- [ ] Médaillon avec l'arme en main, nom, emblème de guilde (si guilde), serveur.
- [ ] Points de vie et énergie, équipement porté (après un changement de zone).
- [ ] Changer d'équipement en jeu : la mise à jour arrive en une seconde environ.
- [ ] Fame officielle illustrée (PvE, PvP, récolte, artisanat, pêche, agriculture).

**Patrimoine**
- [ ] Silver en poche : gagner ou dépenser du silver le met à jour presque aussitôt.
- [ ] Ouvrir une banque, cliquer chaque onglet : banque, onglets, objets avec visuels et valeurs.
- [ ] Comparer avec « Est. Market Value » du jeu pour chaque onglet (même total, à l'arrondi).
- [ ] Un relevé « Automatique » du jour apparaît (silver + banques) ; un relevé saisi à la
      main le même jour le remplace.

**Marché, calculateur, builds**
- [ ] Rechercher un objet, ouvrir sa page : prix par ville, historique, visuels.
- [ ] Laisser la page ouverte quelques minutes : les prix se rafraîchissent seuls.
- [ ] Calculateur de marge depuis une page d'objet.
- [ ] Créer un build (choix des objets avec visuels), voir son coût, comparer deux builds.

**Objectifs, progression, profils**
- [ ] Créer, modifier, terminer un objectif.
- [ ] Ajouter une progression et un relevé.
- [ ] Deuxième profil : basculer de l'un à l'autre (liste en haut à gauche).

**Apparence**
- [ ] Paramètres → Apparence : Auto, Clair, Sombre (la barre de titre suit).
- [ ] Un paysage différent par page, soleil en clair, lune en sombre.
- [ ] Bulle de l'assistant en bas à droite : clignements, regard, carte « Bientôt », masquer et
      réafficher.

**Sessions** (nouveau)
- [ ] Jouer une heure : la session apparaît avec sa durée, le butin et le silver ramassés.
- [ ] Après 30 minutes sans activité, la session suivante est une nouvelle session.
- [ ] Ouvrir la banque de guilde : elle apparaît avec ses onglets.

**Builds méta** (nouveau)
- [ ] Builds méta → onglet PvP → « Collecter maintenant » : des combats arrivent (quelques secondes).
- [ ] Filtrer par taille de groupe (solo), chercher une arme par son nom, ouvrir un build.
- [ ] Onglet Guides → « Mettre à jour les guides » : une centaine de guides, filtre PvE.
- [ ] « Créer un build » depuis une statistique ou un guide : l'éditeur est pré-rempli.
- [ ] « Lire le guide » ouvre la page dans le navigateur.

**Artisanat et île** (nouveau)
- [ ] Artisanat : choisir un objet, changer la ville et le focus, lire le profit.
- [ ] Île : créer une île, des parcelles, noter une récolte ; sa valeur s'affiche.

**Monde** (nouveau)
- [ ] « Télécharger les données du monde » (environ 20 Mo, une fois), puis passer de Continent royal à
      Outlands.
- [ ] Rechercher une zone, ouvrir sa fiche, cliquer un voisin.
- [ ] « Partir d'ici » sur une ville, « Y aller » sur une autre : chemin sans zone rouge.
- [ ] Mettre une zone en favori avec une note.

**Activités et guides** (nouveau)
- [ ] « Nouveau guide » : titre, activité, « Insérer un plan type », quelques puces, une liste
      « Avant de partir », un build et une zone liés. Le guide s'affiche bien mis en forme.
- [ ] Cocher la liste « Avant de partir », puis « Tout décocher ».
- [ ] « Vérifié aujourd'hui » : la mention change ; le filtre « À revérifier » l'exclut.
- [ ] Le guide apparaît sur la page du build et sur la fiche de la zone.

**Sauvegarde**
- [ ] Paramètres → Données : exporter une sauvegarde, puis la réimporter (guides, îles et
      zones favorites compris).
- [ ] Paramètres → Données : une sauvegarde automatique du jour est listée.

## 5. Limites connues

- Le **destiny board** n'est pas lisible (le jeu ne l'envoie pas en clair).
- Une banque n'est connue qu'après l'avoir **ouverte** en jeu ; ses onglets se mettent à jour à
  chaque ouverture.
- Certains objets n'ont **pas de valeur** estimée par le jeu (non échangeables) : ils sont listés
  à part et ne comptent pas dans le total.
- Le **blason de guilde** officiel n'est pas publié par le jeu : l'emblème est dessiné par Basile.
- La fame officielle est recalculée par l'éditeur toutes les quelques heures.
- **Builds méta** : le killboard ne garde que les combats récents ; les soigneurs et soutiens
  meurent peu en groupe, leur taux de victoire est donc flatteur. Les guides MetaBattle sont
  communautaires et parfois anciens (signalés).
- **Monde** : pas de routes d'Avalon (elles changent sans cesse) ni de ressources par zone
  (aucune source fiable).
- **Artisanat** : les réductions de focus par maîtrise et la qualité obtenue ne sont pas encore
  calculées.

## 6. Signaler un problème

Paramètres → Diagnostic : copiez le chemin des **journaux**, puis envoyez le dernier fichier de
journal avec l'heure du problème. Il indique notamment le mode de capture utilisé, les
ouvertures de banque et la raison d'un arrêt de la capture.

Pour désinstaller : Paramètres Windows → Applications → Basile. Le dossier de données est
conservé (supprimez-le à la main pour repartir de zéro).
