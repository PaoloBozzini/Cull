#!/usr/bin/env bash
#
# select-photos.sh
# Raccoglie le foto selezionate (JPG rinominati con un "+" davanti) e i loro RAW
# in un'unica cartella "Selected" al livello del progetto (NON dentro il giorno).
#
# Struttura di partenza (creata dallo script di import):
#   DEST_DIR/
#     2025-10-20/
#       JPG/        <- qui selezioni rinominando  +NOME.jpg
#       RAW/
#       JPG_lowres/
#     2025-10-21/ ...
#
# Struttura prodotta:
#   DEST_DIR/
#     Selected/
#       JPG/        <- i jpg selezionati
#       RAW/        <- i RAW corrispondenti
#       Edited/     <- vuota, per le tue versioni modificate
#
# Uso:
#   ./select-photos.sh [DEST_DIR] [SELECTED_DIR]

# === CONFIG ===
DEST_DIR="${1:-Norvegia}"                 # cartella del progetto (default: Norvegia)
SELECTED_DIR="${2:-$DEST_DIR/Selected}"   # output al livello del progetto
MODE="copy"                               # "copy" (consigliato) oppure "move"
STRIP_PLUS=true                           # rimuove il "+" nei file di destinazione
RAW_EXTS=(nef cr2 arw raf)

SEL_JPG="$SELECTED_DIR/JPG"
SEL_RAW="$SELECTED_DIR/RAW"
SEL_EDITED="$SELECTED_DIR/Edited"
mkdir -p "$SEL_JPG" "$SEL_RAW" "$SEL_EDITED"

# nullglob: i glob senza match spariscono invece di restare letterali
# nocaseglob: .jpg matcha anche .JPG, .NEF, ecc.
shopt -s nullglob nocaseglob

transfer() {
    # $1 = sorgente, $2 = destinazione (-n = non sovrascrivere mai)
    if [[ "$MODE" == "move" ]]; then
        mv -n "$1" "$2"
    else
        cp -pn "$1" "$2"
    fi
}

sel_jpg=0; sel_raw=0; miss_raw=0

while IFS= read -r day_dir; do
    # salta la cartella Selected stessa (ha anch'essa una sottocartella JPG)
    [[ "$day_dir" -ef "$SELECTED_DIR" ]] && continue

    jpg_dir="$day_dir/JPG"
    raw_dir="$day_dir/RAW"
    [[ -d "$jpg_dir" ]] || continue
    day_name=$(basename "$day_dir")

    # solo i JPG selezionati = quelli che iniziano con "+"
    for jpg in "$jpg_dir"/+*.jpg "$jpg_dir"/+*.jpeg; do
        [[ -e "$jpg" ]] || continue

        base=$(basename "$jpg")      # +DSC_1234.jpg
        noplus="${base#+}"           # DSC_1234.jpg
        stem="${noplus%.*}"          # DSC_1234
        jext="${noplus##*.}"         # jpg / jpeg
        jext_lc=$(printf '%s' "$jext" | tr '[:upper:]' '[:lower:]')

        # nome di destinazione (con o senza "+")
        if $STRIP_PLUS; then out_stem="$stem"; else out_stem="+$stem"; fi

        # trova il RAW corrispondente nello STESSO giorno
        raw_src=""
        for ext in "${RAW_EXTS[@]}"; do
            for cand in "$raw_dir/$stem".$ext; do
                [[ -f "$cand" ]] && { raw_src="$cand"; break 2; }
            done
        done

        # gestione collisioni: se il nome esiste già, aggiungo il giorno
        # (così JPG e RAW restano accoppiati con lo stesso stem)
        dest_stem="$out_stem"
        if [[ -e "$SEL_JPG/$dest_stem.$jext_lc" ]]; then
            dest_stem="${out_stem}__${day_name}"
        fi

        echo "⭐ $day_name → $base"
        transfer "$jpg" "$SEL_JPG/$dest_stem.$jext_lc"
        sel_jpg=$((sel_jpg + 1))

        if [[ -n "$raw_src" ]]; then
            raw_ext="${raw_src##*.}"
            echo "   └─ RAW: $(basename "$raw_src")"
            transfer "$raw_src" "$SEL_RAW/$dest_stem.$raw_ext"
            sel_raw=$((sel_raw + 1))
        else
            echo "   └─ ⚠️  RAW non trovato per $stem"
            miss_raw=$((miss_raw + 1))
        fi
    done
done < <(find "$DEST_DIR" -mindepth 1 -maxdepth 1 -type d | sort)

echo
echo "✅ Fatto. JPG selezionati: $sel_jpg | RAW copiati: $sel_raw | RAW mancanti: $miss_raw"
echo "   → $SELECTED_DIR  (JPG / RAW / Edited)"
