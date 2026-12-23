/* Applique le thème choisi avant l'affichage (évite un flash de couleur). */
(function(){var t;try{t=localStorage.getItem("mtb:theme")}catch(e){}if(t==="light"||t==="dark")document.documentElement.dataset.theme=t;})();
