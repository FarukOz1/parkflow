#!/bin/zsh
cd "$(dirname "$0")/vision" || exit 1
if ! curl -fsS http://localhost:3000/api/health >/dev/null; then
  echo 'Önce ParkFlow-Baslat.command ile sunucuyu açın.'
  exit 1
fi
echo '1) ParkFlow Demo AVM   2) Metro P+R Demo'
read "choice?Otopark numarası: "
case "$choice" in
  1) site=mall ;;
  2) site=metro ;;
  *) exit 1 ;;
esac
echo 'Kamera sıraları: B1-A, B1-B, B2-A, B2-B'
read "row?Kameranın gördüğü sıra: "
echo '1) Yerel kamera   2) IP kamera   3) Video dosyası'
read "mode?Kaynak numarası: "
case "$mode" in
  1) read "index?Kamera numarası [0]: "
     source_args=(--camera "${index:-0}") ;;
  2) read -rs "PARKFLOW_STREAM_URL?RTSP veya HTTP adresi (gizli): "
     export PARKFLOW_STREAM_URL
     echo
     source_args=(--stream) ;;
  3) read "video?Video dosyasının tam yolu: "
     source_args=(--video "$video") ;;
  *) exit 1 ;;
esac
echo "Tesis $site · sıra $row. Algılanan araçlar bu tesisin kayıtlarını günceller. Durdurmak için Ctrl+C."
exec .venv/bin/python live_row.py --site "$site" --row "cam-${row:u}" "${source_args[@]}"
