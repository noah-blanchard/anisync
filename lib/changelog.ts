export type ChangelogRelease = {
  version: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  title: string;
  changes: string[];
};

/** Newest first. Add an entry (and bump package.json) with each user-facing change. */
export const CHANGELOG: ChangelogRelease[] = [
  {
    version: "1.17.0",
    date: "2026-11-30",
    title: "AniSync Mag",
    changes: [
      "Chaque semaine, un magazine écrit à partir de ta liste : AniSync Mag, sur l'accueil.",
      "Une vraie maquette de magazine qui se feuillette : les pages tournent en 3D au doigt, à la souris ou avec les flèches, en double page sur grand écran.",
      "Au sommaire : la une avec ton anime star, l'édito de la semaine, un grand reportage, ton top 5, des faits divers tirés de ta liste, l'interview exclusive de ton compagnon, un horoscope otaku et un quiz « devine l'anime ».",
      "Imprime-le en A4 depuis le bouton imprimante.",
    ],
  },
  {
    version: "1.16.0",
    date: "2026-11-30",
    title: "Mode rythme",
    changes: [
      "Ton opening devient un jeu de rythme : les notes tombent au tempo de la musique composée à partir de ta liste (Stats → 🎮, ou « Jouer ce morceau » à la fin de l'opening).",
      "La partition naît du morceau lui-même : grosse caisse, caisse claire, arpèges et mélodie du refrain, avec des notes longues à tenir.",
      "Un morceau du jour, le même sur tous tes appareils, et « Autre morceau » pour en composer un nouveau.",
      "Trois difficultés, des jugements Parfait / Super / Bien, des combos, et le mode Fever (×1,5) au refrain dès 30 de combo.",
      "Note de S à D, Full Combo et records par morceau. Ton compagnon danse pendant la partie et commente ta performance.",
      "Au doigt sur téléphone, avec D F J K (ou les flèches) sur ordinateur.",
    ],
  },
  {
    version: "1.15.0",
    date: "2026-11-30",
    title: "Ton compagnon",
    changes: [
      "Un compagnon vit maintenant dans AniSync : il éclot d'un œuf, puis grandit avec chaque épisode (1 XP) et chaque anime terminé (25 XP). Donne-lui un nom !",
      "Sa lignée suit tes genres : Flamme (action, sport), Astral (fantasy, SF), Pétale (comédie, romance, tranche de vie) ou Ombre (drame, mystère, thriller).",
      "Cinq stades (Œuf, Bébé, Jeune, Adulte, Légendaire), avec une cinématique d'évolution.",
      "Son humeur suit ton rythme : fier quand tu termines un anime, ému après un 10/10, il s'ennuie puis s'endort si tu ne regardes plus rien.",
      "Il te parle de tes anime, se laisse caresser, gagne des traits de caractère et débloque sept accessoires (écharpe, couronne, casque audio…).",
      "Il se tient en haut de l'accueil et réagit à chaque épisode ajouté ; touche-le pour ouvrir sa page.",
    ],
  },
  {
    version: "1.14.0",
    date: "2026-11-30",
    title: "Ton opening",
    changes: [
      "Stats → Opening : AniSync réalise le générique d'ouverture d'un anime dont tu es le héros, à partir de ta liste.",
      "La musique est composée en direct : batterie, basse, nappes, arpèges et mélodie, sur la progression « royale » des openings. Le style suit tes genres (shōnen survolté, épopée, lumineux ou sombre).",
      "Le casting : ta référence, ton premier amour, ton obsession, ton dernier coup de cœur, ton combat en cours, l'abandon qui te hante… chacun présenté à l'écran.",
      "Tes heures et tes épisodes qui défilent sur la montée, puis un refrain monté au rythme de la batterie, et un titre rien qu'à toi.",
      "« Nouvelle version » change la mélodie, le titre et le montage. « Exporter la vidéo » l'enregistre avec le son, prête à partager.",
    ],
  },
  {
    version: "1.13.0",
    date: "2026-11-30",
    title: "La galaxie",
    changes: [
      "Nouvelle Galaxie 3D (Stats → Galaxie, ou ✦ dans la bibliothèque) : chaque anime de ta liste devient une jaquette dans l'espace, avec une entrée en hyperespace.",
      "Un amas par genre ; plus ta note est haute, plus la jaquette est grande et brille ; tes 10/10 pulsent, ce que tu regardes est en orbite autour du cœur, ton « À voir » forme un halo et tes abandons une ceinture d'astéroïdes.",
      "Les suites sont reliées en constellations, parcourues par une étincelle de la première saison à la suivante.",
      "Touche une jaquette : la caméra vole jusqu'à elle, puis « Ouvrir la fiche ».",
      "Machine à remonter le temps : rejoue ton historique, les jaquettes apparaissent une à une à leur date.",
      "Quatre formes : Galaxie, Spirale (une année par étage), Sphère (les mieux notés en haut) et Tunnel (avance dans tes années).",
      "Gravité : secoue ton téléphone (ou ⚡) et tout s'écroule… avant de revenir en place. Gyroscope : incline le téléphone pour regarder autour.",
      "Capture : partage une image de ta galaxie.",
    ],
  },
  {
    version: "1.12.0",
    date: "2026-11-30",
    title: "Listes perso AniList",
    changes: [
      "Range tes anime dans tes listes perso AniList : touche une liste dans la fiche d'un anime pour l'y ajouter ou l'en retirer.",
      "Bibliothèque : garde le doigt appuyé sur une jaquette (ou « Sélectionner ») pour en cocher plusieurs, puis « Ajouter » ou « Retirer » d'une liste.",
      "Bibliothèque : « Remplir une liste » ajoute ou retire un anime d'un simple tap sur sa jaquette.",
      "Nouveau filtre par liste perso dans la bibliothèque.",
      "Paramètres → Mes listes perso : crée, renomme, réordonne et supprime tes listes. MyAnimeList n'a pas de listes perso : elles restent sur AniList.",
    ],
  },
  {
    version: "1.11.0",
    date: "2026-11-06",
    title: "Séries et films, sans Simkl",
    changes: [
      "Simkl est retiré : plus de connexion ni de compte externe, tes anime restent synchronisés sur MyAnimeList et AniList.",
      "Tes séries et tes films sont suivis directement dans AniSync : recherche via TMDB, +1 sur l'épisode suivant, « À jour » et date de la prochaine diffusion.",
      "Les séries et films que tu suivais via Simkl ne sont pas repris : ajoute-les de nouveau depuis Ajouter.",
    ],
  },
  {
    version: "1.10.1",
    date: "2026-11-06",
    title: "Simkl ne modifie plus tes anime",
    changes: [
      "Simkl ne modifie plus jamais tes anime sur MyAnimeList et AniList : il ne fait que recopier leur état.",
      "Paramètres → Restaurer ma liste : remets MAL et AniList dans l'état d'un instantané quotidien, différence par différence.",
    ],
  },
  {
    version: "1.10.0",
    date: "2026-11-06",
    title: "Séries, films et Simkl",
    changes: [
      "Connecte Simkl dans Paramètres : tes anime y sont synchronisés en même temps que sur MyAnimeList et AniList.",
      "Suis aussi tes séries et tes films : recherche-les dans Ajouter, +1 marque l'épisode suivant, et un bouton « Vu » pour les films.",
      "Nouveau filtre Tout / Anime / Séries / Films sur l'accueil et dans la bibliothèque.",
      "« Tout vérifier » et la comparaison incluent Simkl : « Absent sur Simkl », « Garder Simkl ».",
    ],
  },
  {
    version: "1.9.0",
    date: "2026-10-28",
    title: "Historique, comparaison et Wrapped",
    changes: [
      "Nouvel onglet Historique : ta liste depuis le début, tes notes année après année, et jour par jour la taille de ta liste, ton backlog (avec sa tendance) et un journal de tes changements.",
      "Nouvel onglet Comparer : deux sélections côte à côte (par exemple 2024 contre 2025, ou films contre séries), avec chiffres, notes, genres et profils.",
      "AniSync Wrapped : ton année en cartes plein écran, du temps passé à ton coup de cœur, avec une image à partager.",
    ],
  },
  {
    version: "1.8.0",
    date: "2026-10-28",
    title: "Les stats de tes amis",
    changes: [
      "« Analyser un profil » dans Stats : cherche un pseudo AniList et retrouve toutes les stats de sa liste publique.",
      "Toi et ton ami : compatibilité de vos goûts, vos plus gros désaccords, vos coups de cœur communs et ses favoris que tu n'as pas vus.",
      "Les profils consultés restent dans les récents ; un titre absent de ta liste s'ouvre sur AniList.",
    ],
  },
  {
    version: "1.7.0",
    date: "2026-10-28",
    title: "Stats : temps, backlog et succès",
    changes: [
      "Nouvel onglet Temps : calendrier de l'année, 24 derniers mois, saisonnalité, jour de la semaine, séries de mois actifs, rythme de visionnage et simulcast.",
      "Nouvel onglet Backlog : taille, âge, temps pour tout voir à ton rythme, suggestions « À regarder ensuite » selon tes genres préférés, titres oubliés.",
      "Notes : nuage de points de tes notes face à la moyenne AniList.",
      "Catalogue : tes studios fétiches et ceux où tu es le plus sévère.",
      "Profil : quatre axes de plus (diffusion, format, fidélité aux sagas, backlog) et quatorze succès en bronze, argent et or.",
      "Nouveau filtre : année de fin de visionnage.",
    ],
  },
  {
    version: "1.6.0",
    date: "2026-10-28",
    title: "Stats",
    changes: [
      "Nouvelle page Stats : temps passé, statuts, activité par année, abandons et records de ta liste.",
      "Goûts : genres et tags par nombre, heures, note moyenne, affinité ou écart avec la communauté, plus tes combinaisons favorites et les genres à creuser.",
      "Notes : ton profil de noteur (générosité, amplitude, accord avec la communauté), la distribution de tes notes et leur traduction sur une base commune.",
      "Catalogue : formats, longueurs, décennies, années, saisons, sources, studios, pays et popularité.",
      "Profil : ton type de spectateur sur sept axes, avec des médailles bronze, argent et or.",
      "Filtres par statut, genre, tag, note, format, décennie, source, studio et pays ; touche une barre pour voir les titres.",
    ],
  },
  {
    version: "1.5.0",
    date: "2026-10-28",
    title: "Des boosters illustrés",
    changes: [
      "Chaque paquet a son illustration, teintée à ses couleurs : Hokusai, Van Gogh, Munch, Kandinsky…",
      "Nouveau design : grain de papier, trame d'impression, reflet sur la fenêtre et description sur le paquet.",
    ],
  },
  {
    version: "1.4.1",
    date: "2026-10-28",
    title: "Boosters réparés",
    changes: ["Les boosters s'ouvrent à nouveau : AniList refusait certains filtres vides."],
  },
  {
    version: "1.4.0",
    date: "2026-10-28",
    title: "8 boosters",
    changes: [
      "Nouvelle page Boosters : fais défiler les paquets et choisis celui à ouvrir.",
      "Six boosters thématiques : Découverte, Saison en cours, Rétro, Cinéma, Isekai et Frissons, chacun avec son look.",
      "Avec le contenu adulte activé, deux boosters de plus : Ecchi et Hentai. Les autres restent tout public.",
      "Les raretés se calculent dans chaque booster : chaque paquet a ses propres pépites.",
      "Saison en cours propose une suite seulement si tu as vu la saison d'avant.",
      "Option pour flouter les couvertures hentai jusqu'à ce que tu touches la carte.",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-10-28",
    title: "Boosters",
    changes: [
      "Ouvre des boosters depuis l'accueil : déchire le paquet, découvre 5 animes et ajoute-les à ta liste d'un glissement.",
      "Raretés Commune, Rare, Épique et Pépite, la perle méconnue la mieux notée, toujours révélée en dernier.",
      "Les animes déjà dans ta liste ou passés récemment ne reviennent pas, et tu peux annuler ton dernier choix.",
      "Option « Contenu adulte » dans les paramètres pour inclure l'ecchi et le +18 dans les boosters.",
    ],
  },
  {
    version: "1.2.0",
    date: "2026-10-28",
    title: "Comme une vraie app",
    changes: [
      "Le zoom est désactivé dans l'app installée (pincement et double tap).",
      "Nouvelle page Nouveautés pour suivre l'évolution d'AniSync.",
    ],
  },
  {
    version: "1.1.0",
    date: "2026-10-27",
    title: "Installable sur téléphone",
    changes: [
      "AniSync s'installe sur l'écran d'accueil, avec icônes et écrans de démarrage iOS.",
      "Page hors ligne quand le réseau ne répond pas.",
      "Invitation à installer l'app, guide pas à pas pour iPhone et QR code pour l'ouvrir sur mobile.",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-10-27",
    title: "Première version",
    changes: [
      "Synchronisation de ta liste entre MyAnimeList et AniList, en un geste.",
      "Accueil, bibliothèque, ajout d'animes et paramètres.",
      "Comparaison des deux listes et synchronisation en masse des écarts.",
      "Thème clair, sombre ou automatique.",
    ],
  },
];
