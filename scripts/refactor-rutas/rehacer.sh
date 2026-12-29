#!/usr/bin/env bash
# Rehace el refactor de agency-routes.mjs (receta.txt: 47 módulos en routes/) sobre el checkout actual, con un commit por módulo.
# Sirve si main cambió agency-routes.mjs antes de mergear: en vez de resolver conflictos, se repite la mudanza.
#
# Antes de correrlo, en una rama nueva desde main y con el árbol limpio:
#   git checkout claude/refactor-agency-routes-8e2424 -- scripts/refactor-rutas   (este kit)
#   git cherry-pick <commit "lista de admins de Google a routes/admin-google-emails.mjs">
#   git cherry-pick <commit "test(rutas): los tests que buscan texto ... leen también routes/*.mjs">  (o los 2 tests de ese commit)
# Uso: bash scripts/refactor-rutas/rehacer.sh
#
# Cada paso: mueve el tramo (extract.mjs), node --check, monta las rutas en un banco aislado (copia de la app con su propia
# carpeta .agent; timers, procesos hijos y red bloqueados: no toca datos reales ni el puente del 5680) y exige la misma
# huella que el código de partida (rutas, orden, texto de handlers y temporizadores). Si algo difiere, se detiene sin commit.
# Al final: correr la suite (node --test __tests__/*.test.mjs) y comparar con la de main.
set -u
K=$(cd "$(dirname "$0")" && pwd)
R=$(git -C "$K" rev-parse --show-toplevel)
cd "$R"
[ -f routes/admin-google-emails.mjs ] || { echo "Falta routes/admin-google-emails.mjs: primero el cherry-pick del commit del email."; exit 1; }
[ -z "$(git status --porcelain -- agency-routes.mjs routes)" ] || { echo "agency-routes.mjs o routes/ tienen cambios sin commitear."; exit 1; }
[ -d node_modules/acorn ] || { echo "Falta node_modules/acorn (npm ci)."; exit 1; }

T=$(mktemp -d)
export REG="$T/registro.json"
NM="${KS_NODE_MODULES:-}"; d=$(dirname "$R")  # KS_NODE_MODULES: carpeta node_modules con playwright si no está arriba del repo
while [ -z "$NM" ] && [ "$d" != / ]; do [ -d "$d/node_modules/playwright" ] && NM="$d/node_modules" && break; d=$(dirname "$d"); done
prep() {
  mkdir -p "$T/$1/.agent" "$T/$1/app"
  [ -n "$NM" ] && ln -s "$NM" "$T/$1/node_modules"
  for e in "$R"/* "$R"/.[!.]*; do
    [ -e "$e" ] || continue
    b=$(basename "$e")
    case "$b" in .git|.claude|node_modules|media|promo-video-studio|android-app|_archivo-tradeshare) ln -s "$e" "$T/$1/app/$b";; *) cp -r "$e" "$T/$1/app/";; esac
  done
}
huella() {
  rm -rf "$T/$1/.agent"; mkdir -p "$T/$1/.agent"
  (cd "$T" && timeout 180 node "$K/harness.mjs" "$T/$1/app" "$T/$2.json" >/dev/null 2>&1)
}
prep app; huella app base
echo "huella base: $(node -e "const j=require('$T/base.json');console.log('error='+j.error,'rutas='+j.routes.length,'eventos='+j.events.length)")"
node -e "process.exit(require('$T/base.json').error ? 1 : 0)" || { echo "El código de partida no monta en el banco (ver error arriba)."; exit 1; }

pick() { # etiqueta[#N|#last] campo(1=inicio,2=fin)
  local lab="$1" n="" all
  if [[ "$lab" == *#* ]]; then n="${lab##*#}"; lab="${lab%#*}"; fi
  all=$(awk -F'\t' -v L="$lab" -v F="$2" '$3==L {split($1,a,"-"); print a[F]}' "$T/mapa.txt")
  if [ -z "$n" ]; then echo "$all"; elif [ "$n" = last ]; then echo "$all" | tail -1; else echo "$all" | sed -n "${n}p"; fi
}
paso=0
while IFS='|' read -r ini fin mod fn desc msg; do
  [ -z "$ini" ] && continue
  paso=$((paso + 1))
  node "$K/map.mjs" agency-routes.mjs > "$T/mapa.txt"
  from=$(pick "$ini" 1); to=$(pick "$fin" 2)
  if [ "$(echo "$from" | wc -w)" != 1 ] || [ "$(echo "$to" | wc -w)" != 1 ]; then echo "[$paso] etiquetas no encontradas o ambiguas: '$ini' / '$fin'"; exit 1; fi
  node "$K/extract.mjs" --file agency-routes.mjs --from "$from" --to "$to" --module "$mod" --fn "$fn" --desc "$desc" | grep -v '^{' || { echo "[$paso] extract falló en $mod"; exit 1; }
  for f in agency-routes.mjs "$mod"; do node --check "$f" || { echo "[$paso] node --check falla en $f"; exit 1; }; done
  cp "$R"/*.mjs "$T/app/app/"; rm -rf "$T/app/app/routes"; cp -r "$R/routes" "$T/app/app/routes"
  huella app paso
  node "$K/compare.mjs" "$T/base.json" "$T/paso.json" > "$T/cmp.txt" || { echo "[$paso] la huella cambió en $mod:"; cat "$T/cmp.txt"; exit 1; }
  git add "$mod" agency-routes.mjs && git commit -q -m "refactor(rutas): $msg" && echo "[$paso] OK $(git log --oneline -1)"
done < "$K/receta.txt"

node "$K/rewrap.mjs" agency-routes.mjs
cp "$R"/*.mjs "$T/app/app/"; huella app final
node "$K/compare.mjs" "$T/base.json" "$T/final.json" || { echo "La huella cambió al re-envolver."; exit 1; }
git add agency-routes.mjs && git commit -q -m "style(rutas): re-envolver los objetos deps del orquestador (solo formato)"
echo "Listo: $(wc -l < agency-routes.mjs) líneas en agency-routes.mjs, $(ls routes/*.mjs | wc -l) módulos. Falta: node --test __tests__/*.test.mjs"
rm -rf "$T"
