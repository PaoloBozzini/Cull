#!/usr/bin/env bash

# === CONFIG ===
SOURCE_DIR="${1:-.}"         # cartella sorgente (default: quella corrente)
DEST_DIR="${2:-Norvegia}"    # cartella di destinazione (default: ./Giappone)
LOWRES_QUALITY=75            # percentuale qualità per jpg ridotti
LOWRES_MAX_WIDTH=1920        # larghezza massima per le versioni leggere

mkdir -p "$DEST_DIR"

# Funzione per estrarre la data (es. 2025-10-20)
get_date_taken() {
    exiftool -DateTimeOriginal -d "%Y-%m-%d" "$1" 2>/dev/null | awk -F': ' '{print $2}'
}

# Loop su tutti i file foto
find "$SOURCE_DIR" -maxdepth 1 -type f \( -iname "*.jpg" -o -iname "*.jpeg" -o -iname "*.nef" -o -iname "*.cr2" -o -iname "*.arw" -o -iname "*.raf" \) | while read -r file; do
    date_taken=$(get_date_taken "$file")

    # se non trova la data, metti "sconosciuta"
    if [[ -z "$date_taken" ]]; then
        date_taken="sconosciuta"
    fi

    # Crea sottocartelle
    RAW_DIR="$DEST_DIR/$date_taken/RAW"
    JPG_DIR="$DEST_DIR/$date_taken/JPG"
    LOWRES_DIR="$DEST_DIR/$date_taken/JPG_lowres"

    mkdir -p "$RAW_DIR" "$JPG_DIR" "$LOWRES_DIR"

    # Estensione minuscola
    ext="${file##*.}"
    ext_lower=$(echo "$ext" | tr '[:upper:]' '[:lower:]')
    base_name=$(basename "$file")

    case "$ext_lower" in
        jpg|jpeg)
            echo "📸 JPG: $file → $JPG_DIR"
            mv "$file" "$JPG_DIR/$base_name"

            # Crea versione leggera
            lowres_file="$LOWRES_DIR/${base_name%.*}_lowres.jpg"
            echo "   └─ Creazione versione leggera: $lowres_file"
            ffmpeg -y -i "$JPG_DIR/$base_name" -vf "scale='min($LOWRES_MAX_WIDTH,iw)':-1" -qscale:v 5 "$lowres_file" >/dev/null 2>&1
            ;;
        nef|cr2|arw|raf)
            echo "📷 RAW: $file → $RAW_DIR"
            mv "$file" "$RAW_DIR/$base_name"
            ;;
        *)
            echo "⚠️  Tipo file non riconosciuto: $file"
            ;;
    esac
done

echo "✅ Organizzazione completata! Tutte le foto sono in: $DEST_DIR"
