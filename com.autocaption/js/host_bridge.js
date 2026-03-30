/**
 * host_bridge.js - AutoCaption Host Bridge for Premiere Pro
 *
 * STRATEGY: The main bundle (js/index.js) passes its entire ExtendScript
 * payload in ONE evalScript call with obfuscated code. We monkey-patch
 * CSInterface.prototype.evalScript to intercept that call and append
 * PPRO-aware overrides at the END of the script string — so our
 * getFileInfo(), exportSelectedAudio() etc. win the "last write wins"
 * race in the ExtendScript engine.
 */
(function () {
    'use strict';

    // ==================== HOST DETECTION ====================
    var _cs = new CSInterface();
    var HOST_ID = 'AEFT';
    try {
        var env = _cs.hostEnvironment;
        if (env && env.appId) { HOST_ID = env.appId; }
    } catch (e) {}

    var IS_PPRO = (HOST_ID === 'PPRO');
    window.__AC_HOST__ = HOST_ID;
    window.__AC_IS_PPRO__ = IS_PPRO;

    console.log('[AC Bridge] Host:', HOST_ID, '| IS_PPRO:', IS_PPRO);

    if (!IS_PPRO) {
        console.log('[AC Bridge] Running in After Effects — no patches needed.');
        return; // Nothing to do in AE
    }

    // ==================== PPRO OVERRIDE CODE ====================
    // This ExtendScript code is appended to EVERY evalScript call.
    // It overrides getFileInfo() and exportSelectedAudio() with PPRO-aware versions.
    // It is safe to append to any script because it only REDEFINES functions.
    var PPRO_OVERRIDES = [
        // JSON2 safety check
        'if(!this.JSON){this.JSON={};};',

        // Host detection helper
        'function __ac_isppro(){try{return app.name&&app.name.indexOf("Premiere")!==-1;}catch(e){return false;}}',

        // Find a clip on the PPRO timeline using multiple strategies
        'function __ac_findClip(seq){',
        '  var i,j,t,c,n;',
        // Strategy 1+2: isSelected() / .selected
        '  for(i=0;i<seq.audioTracks.numTracks;i++){t=seq.audioTracks[i];for(j=0;j<t.clips.numItems;j++){c=t.clips[j];try{if(c.isSelected&&c.isSelected())return c;}catch(e){}try{if(c.selected)return c;}catch(e){}}}',
        '  for(i=0;i<seq.videoTracks.numTracks;i++){t=seq.videoTracks[i];for(j=0;j<t.clips.numItems;j++){c=t.clips[j];try{if(c.isSelected&&c.isSelected())return c;}catch(e){}try{if(c.selected)return c;}catch(e){}}}',
        // Strategy 3: Clip at playhead (CTI)
        '  try{var cti=seq.getPlayerPosition();if(cti&&cti.ticks!==undefined){var ct=parseInt(cti.ticks,10);for(i=0;i<seq.audioTracks.numTracks;i++){t=seq.audioTracks[i];for(j=0;j<t.clips.numItems;j++){c=t.clips[j];try{if(parseInt(c.start.ticks,10)<=ct&&parseInt(c.end.ticks,10)>=ct)return c;}catch(e){}}}}}catch(e){}',
        // Strategy 4: First audio clip
        '  for(i=0;i<seq.audioTracks.numTracks;i++){t=seq.audioTracks[i];if(t.clips.numItems>0)return t.clips[0];}',
        // Strategy 5: First video clip
        '  for(i=0;i<seq.videoTracks.numTracks;i++){t=seq.videoTracks[i];if(t.clips.numItems>0)return t.clips[0];}',
        '  return null;',
        '}',

        // Get path from project item
        'function __ac_getPath(pi){var p="";try{p=pi.getMediaPath();if(p&&p!="")return p;}catch(e){}try{p=pi.treePath;if(p&&p!="")return p;}catch(e){}return null;}',

        // Override getFileInfo() — called directly by the main bundle
        'function getFileInfo(){',
        '  if(!__ac_isppro()){',
        '    try{var comp=app.project.activeItem;if(!comp||(typeof CompItem!=="undefined"&&!(comp instanceof CompItem)))return "ERROR:No active composition";',
        '    var al=null;for(var i=1;i<=comp.numLayers;i++){var ly=comp.layer(i);if(ly.selected&&ly.hasAudio){al=ly;break;}}',
        '    if(!al)return "ERROR:No audio layer selected";',
        '    if(!al.source||!al.source.file)return "ERROR:Audio layer has no source file";',
        '    var f=al.source.file;if(!f.exists)return "ERROR:File does not exist";',
        '    var fs=f.length;if(fs>200*1024*1024)return "ERROR:File too large (max 200MB)";',
        '    return JSON.stringify({fsName:f.fsName,name:f.name,size:fs});',
        '    }catch(e){return "ERROR:"+e.toString();}',
        '  }',
        // PPRO path
        '  try{',
        '    if(!app.project)return "ERROR:No project open";',
        '    var seq=app.project.activeSequence;',
        '    if(!seq)return "ERROR:Double-click a sequence in the Project panel to open it";',
        '    var clip=__ac_findClip(seq);',
        '    if(!clip){var a=seq.audioTracks.numTracks,v=seq.videoTracks.numTracks;return "ERROR:No clip found ("+a+" audio, "+v+" video tracks). Position playhead over a clip.";}',
        '    var pi=clip.projectItem;if(!pi)return "ERROR:Cannot access project item from clip";',
        '    var fp=__ac_getPath(pi);if(!fp)return "ERROR:Cannot get file path. Is the media online?";',
        '    var file=new File(fp);if(!file.exists)return "ERROR:File not on disk: "+fp;',
        '    var sz=file.length;if(sz>200*1024*1024)return "ERROR:File too large (max 200MB)";',
        '    return JSON.stringify({fsName:file.fsName,name:file.name,size:sz});',
        '  }catch(e){return "ERROR:"+e.toString()+(e.line?" L"+e.line:"");}',
        '}',

        // Override exportSelectedAudio()
        'function exportSelectedAudio(){',
        '  if(!__ac_isppro()){',
        '    try{var comp=app.project.activeItem;if(!(typeof CompItem!=="undefined"&&comp instanceof CompItem))return "";',
        '    var sl=comp.selectedLayers;if(!sl||sl.length===0)return "";',
        '    var l=sl[0];if(!(l instanceof AVLayer)||!l.source||!l.source.file)return "";',
        '    if(!l.source.file.exists)return "";return l.source.file.fsName;}catch(e){return "";}',
        '  }',
        '  var r=getFileInfo();if(r.indexOf("ERROR:")===0)return "";',
        '  try{var o=JSON.parse(r);return o.fsName||"";}catch(e){return "";}',
        '}',

        // Ensure testJSON always passes
        'function testJSON(){',
        '  try{if(typeof JSON==="undefined")return "ERROR:JSON is undefined";',
        '  var t=JSON.stringify({a:1});var p=JSON.parse(t);',
        '  return(p.a===1)?"SUCCESS:JSON is working correctly":"ERROR:mismatch";}',
        '  catch(e){return "ERROR:"+e.toString();}',
        '}',
    ].join('\n');

    // ==================== MONKEY-PATCH evalScript ====================
    var _originalEvalScript = CSInterface.prototype.evalScript;

    CSInterface.prototype.evalScript = function (script, callback) {
        // Only inject overrides when running in PPRO
        var patchedScript = script + '\n' + PPRO_OVERRIDES;
        return _originalEvalScript.call(this, patchedScript, callback);
    };

    console.log('[AC Bridge] evalScript monkey-patched for PPRO. Overrides will be appended to every call.');

    // ==================== UI ADAPTATION ====================
    document.addEventListener('DOMContentLoaded', function () {
        var status = document.getElementById('status');
        if (status) { status.textContent = 'Premiere Pro ready — position playhead over a clip'; }

        var badge = document.createElement('div');
        badge.style.cssText = 'position:fixed;top:4px;right:6px;font-size:9px;font-weight:700;' +
            'color:#9aa0a6;letter-spacing:1px;opacity:0.5;pointer-events:none;';
        badge.textContent = 'PPRO';
        document.body && document.body.appendChild(badge);
    });

    console.log('[AC Bridge] PPRO bridge ready.');
})();
