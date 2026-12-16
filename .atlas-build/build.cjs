const fs=require('node:fs');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const original=read('three.source.js');
const start=original.indexOf('24467:')+6;
const stop=original.lastIndexOf('}]);');
if(start<6||stop<start)throw Error('Unexpected library format');
const moduleBody=original.slice(start,stop);
const license=`/*!
 * Three.js r170 | Copyright 2010-2024 Three.js Authors | https://threejs.org
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */`;
const vendor=license+`\nconst THREE=(()=>{const api={};const install=`+moduleBody+`;install({},api,{r(){},d(target,definitions){for(const [name,get] of Object.entries(definitions))Object.defineProperty(target,name,{get});}});return api;})();`;
const model=read('model.js').replace("'use strict';",()=>"'use strict';\n"+vendor).replace('__SAMPLE__',()=>read('sample.js'));
const js=[model,read('scene.js'),read('intake-store.js'),read('map-library.js'),read('material-actions.js'),read('zip-export.js'),read('lecture-ai.js'),read('intake-ui.js'),read('events.js')].join('\n');
new Function(js);
const fragment=read('map.html').replace('/* INTAKE_STYLES */',()=>read('inbox.css')).replace('/* THEME_STYLES */',()=>read('theme.css')).replace('<!-- INTAKE_VIEW -->',()=>read('inbox.html'))+'\n<script data-theme-init>\n'+read('theme.js')+'\n</script>\n<script>\n'+js.replace(/<\/script/gi,'<\\/script')+'\n</script>\n';
const page='<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#101419"><title>자료 지도 · DropMyInfo</title><style>html,body{margin:0;background:#101419}</style></head><body>\n'+fragment+'</body></html>\n';
fs.writeFileSync('dropmyinfo-map.html',page);fs.writeFileSync('dropmyinfo-preview.html',page);
console.log('Built both HTML entries. Three.js r170. '+Buffer.byteLength(page)+' bytes.');
