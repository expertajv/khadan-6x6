#!/bin/bash
# First-person and close-up pictures of the driver: tools/driver_shots.sh outdir [vehicle] [top]
cd "$(dirname "$0")/.."; KD='dispatchEvent(new KeyboardEvent("keydown",{code:'; KU='dispatchEvent(new KeyboardEvent("keyup",{code:'
C='__g.S.cam=0;const h=__g.model.driver;const f=(a,b,v)=>{__g.S.pose=()=>{const c=__g.cam;const e=h.eye(c.position.clone());const M=__g.model.body.matrixWorld;c.near=.05;c.fov=v;c.updateProjectionMatrix();const g=k=>c.position.clone().set(e.x+k[0],e.y+k[1],e.z+k[2]).applyMatrix4(M);const p=g(a);const q=g(b);c.position.copy(p);c.lookAt(q);c.updateMatrixWorld()}};document.getElementById("hud").style.display="none";'
tools/look.sh $1 $1.png "b1|__g.build({veh:\"${2:-six}\",top:\"${3:-open}\",tint:15});__g.begin();__g.setTime(\"Morning\");__g.putAt(60);${KD}\"KeyC\"}))|90" "b2|${KD}\"KeyA\"}));await new Promise(r=>setTimeout(r,420))|2" "b3|${KU}\"KeyA\"}));${KD}\"KeyG\"}))|24" \
"b4|$C f([-.62,.05,1.0],[0,-.1,-.05],38)|3" "b5|$C f([-.16,.0,.62],[0,-.045,0],20)|6" "b6|$C f([.28,-.12,.02],[-.0,-.34,.5],44)|6"
