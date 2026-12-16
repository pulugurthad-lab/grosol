GRO Collection (set aside for later)
------------------------------------
These files are the GRO Collection catalogue and its sample photos. They are NOT part of the live site right now.
To bring the collection back later:
1. Move gro-collection.json back into public/ and the photo folder back to public/gro/
2. In public/index.html set  const SHOW_HOUSE=false  to  true  and re-add the loader line
   fetch('/gro-collection.json') ...  (ask for help and it can be switched back on in a few minutes).
