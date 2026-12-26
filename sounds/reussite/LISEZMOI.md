# Sons de réussite de la bande

Dépose ici des fichiers audio (mp3, ogg, wav, m4a…). Ils apparaissent pour
tout le monde dans Réglages → « Célébration quand tu réussis », avec le nom du
fichier comme libellé (« haaland_haaland.mp3 » → « haaland haaland »).

Garde-les courts (quelques secondes) et légers (moins d'1 Mo). La liste est
relue au plus toutes les heures ; dans les réglages, elle est relue tout de suite.

## Régler un son (facultatif)

Le fichier `reglages.json` de ce dossier permet, pour chaque son, de choisir où
il commence et où il s'arrête (en secondes), et de changer son nom :

```json
{
  "Cristiano Ronaldo - Siuuu.mp3": { "debut": 1 },
  "mon son.mp3": { "debut": 0.5, "fin": 6, "nom": "Mon son" }
}
```

Dans tous les cas, un son ne dure jamais plus de 10 secondes.
