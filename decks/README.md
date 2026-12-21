# Collections

Put your collection files here. Each `*.csv` file is one Collection. It needs a header row and a `spotify` column with a Spotify link of the song. `artist`, `title`, `year` and `year_source` are optional. An optional `.json` file with the same name sets the name, colour, icon and order. The CSV files stay private: git ignores them.

`sample/` is the sample Collection of `pnpm dev`: 40 songs picked by the author, with made-up Spotify ids, so only the fake speaker plays them. The app reads only the files directly in this folder, so a party does not see it.

The full format: [README, "Collection files"](../README.md#collection-files).
