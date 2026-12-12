export function assetSourceDir(outputDir) {
  const sourceByOutputDir = {
    brand: "assets/brand",
    icons: "assets/extension/icons",
    "remilia-fonts": "assets/shared/fonts",
    beetol: "assets/apps/beetol",
    miladymaxxer: "assets/apps/milady-maxxer",
    miladychanSpotlight: "assets/apps/miladychan-portal",
    music: "assets/apps/music",
    "post-reading": "assets/apps/post-reading",
    remistats: "assets/apps/remistats",
    wikiSidebar: "assets/apps/wiki-sidebar",
    models: "assets/models",
  };
  return sourceByOutputDir[outputDir] || null;
}
