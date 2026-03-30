// host/index.jsx - AutoCaption ExtendScript
// Supports: After Effects (AEFT) and Premiere Pro (PPRO)

// ==================== JSON2 LIBRARY ====================
if (!this.JSON) { this.JSON = {}; }

(function () {
    function f(n) { return n < 10 ? '0' + n : n; }

    if (typeof Date.prototype.toJSON !== 'function') {
        Date.prototype.toJSON = function (key) {
            return isFinite(this.valueOf()) ?
                this.getUTCFullYear() + '-' + f(this.getUTCMonth()+1) + '-' +
                f(this.getUTCDate()) + 'T' + f(this.getUTCHours()) + ':' +
                f(this.getUTCMinutes()) + ':' + f(this.getUTCSeconds()) + 'Z' : null;
        };
        String.prototype.toJSON = Number.prototype.toJSON =
        Boolean.prototype.toJSON = function (key) { return this.valueOf(); };
    }

    var cx = /[\u0000\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g,
        escapable = /[\\"\x00-\x1f\x7f-\x9f\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g,
        gap, indent,
        meta = {'\b':'\\b','\t':'\\t','\n':'\\n','\f':'\\f','\r':'\\r','"':'\\"','\\':'\\\\'},
        rep;

    function quote(s) {
        escapable.lastIndex = 0;
        return escapable.test(s) ?
            '"' + s.replace(escapable, function(a) {
                var c = meta[a];
                return typeof c === 'string' ? c : '\\u' + ('0000' + a.charCodeAt(0).toString(16)).slice(-4);
            }) + '"' : '"' + s + '"';
    }

    function str(key, holder) {
        var i, k, v, length, mind = gap, partial, value = holder[key];
        if (value && typeof value === 'object' && typeof value.toJSON === 'function') { value = value.toJSON(key); }
        if (typeof rep === 'function') { value = rep.call(holder, key, value); }
        switch (typeof value) {
            case 'string': return quote(value);
            case 'number': return isFinite(value) ? String(value) : 'null';
            case 'boolean': case 'null': return String(value);
            case 'object':
                if (!value) { return 'null'; }
                gap += indent; partial = [];
                if (Object.prototype.toString.apply(value) === '[object Array]') {
                    length = value.length;
                    for (i = 0; i < length; i++) { partial[i] = str(i, value) || 'null'; }
                    v = partial.length === 0 ? '[]' :
                        gap ? '[\n' + gap + partial.join(',\n' + gap) + '\n' + mind + ']' :
                        '[' + partial.join(',') + ']';
                    gap = mind; return v;
                }
                if (rep && typeof rep === 'object') {
                    length = rep.length;
                    for (i = 0; i < length; i++) { k = rep[i]; if (typeof k === 'string') { v = str(k, value); if (v) { partial.push(quote(k) + (gap ? ': ' : ':') + v); } } }
                } else {
                    for (k in value) { if (Object.hasOwnProperty.call(value, k)) { v = str(k, value); if (v) { partial.push(quote(k) + (gap ? ': ' : ':') + v); } } }
                }
                v = partial.length === 0 ? '{}' :
                    gap ? '{\n' + gap + partial.join(',\n' + gap) + '\n' + mind + '}' :
                    '{' + partial.join(',') + '}';
                gap = mind; return v;
        }
    }

    if (typeof JSON.stringify !== 'function') {
        JSON.stringify = function (value, replacer, space) {
            var i; gap = ''; indent = '';
            if (typeof space === 'number') { for (i = 0; i < space; i++) { indent += ' '; } }
            else if (typeof space === 'string') { indent = space; }
            rep = replacer;
            if (replacer && typeof replacer !== 'function' && (typeof replacer !== 'object' || typeof replacer.length !== 'number')) { throw new Error('JSON.stringify'); }
            return str('', {'': value});
        };
    }

    if (typeof JSON.parse !== 'function') {
        JSON.parse = function (text, reviver) {
            var j;
            function walk(holder, key) {
                var k, v, value = holder[key];
                if (value && typeof value === 'object') {
                    for (k in value) {
                        if (Object.hasOwnProperty.call(value, k)) {
                            v = walk(value, k);
                            if (v !== undefined) { value[k] = v; } else { delete value[k]; }
                        }
                    }
                }
                return reviver.call(holder, key, value);
            }
            text = String(text);
            cx.lastIndex = 0;
            if (cx.test(text)) { text = text.replace(cx, function(a) { return '\\u' + ('0000' + a.charCodeAt(0).toString(16)).slice(-4); }); }
            if (/^[\],:{}\s]*$/.test(text.replace(/\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4})/g,'@').replace(/"[^"\\\n\r]*"|true|false|null|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?/g,']').replace(/(?:^|:|,)(?:\s*\[)+/g,''))) {
                j = eval('(' + text + ')');
                return typeof reviver === 'function' ? walk({'': j}, '') : j;
            }
            throw new SyntaxError('JSON.parse');
        };
    }
}());

// ==================== HOST DETECTION ====================
function getHostApp() {
    try {
        if (app.name && app.name.indexOf("Premiere") !== -1) { return "PPRO"; }
        return "AEFT";
    } catch (e) { return "AEFT"; }
}

// ==================== PREMIERE PRO: CLIP DETECTION ====================
/**
 * Tries multiple strategies to find a clip on the Premiere timeline.
 * Returns the TrackItem or null.
 * Strategy 1: isSelected() on all clips
 * Strategy 2: clip.selected property
 * Strategy 3: Clip at playhead (CTI) position
 * Strategy 4: First clip on any audio track
 */
function ppro_findClip(seq) {
    var i, j, track, clip, numTracks, numClips;

    // --- Strategy 1 & 2: Selected clip via isSelected() or .selected ---
    // Check audio tracks first
    numTracks = seq.audioTracks.numTracks;
    for (i = 0; i < numTracks; i++) {
        track = seq.audioTracks[i];
        numClips = track.clips.numItems;
        for (j = 0; j < numClips; j++) {
            clip = track.clips[j];
            try { if (clip.isSelected && clip.isSelected()) { return clip; } } catch(e){}
            try { if (clip.selected === true) { return clip; } } catch(e){}
        }
    }
    // Check video tracks
    numTracks = seq.videoTracks.numTracks;
    for (i = 0; i < numTracks; i++) {
        track = seq.videoTracks[i];
        numClips = track.clips.numItems;
        for (j = 0; j < numClips; j++) {
            clip = track.clips[j];
            try { if (clip.isSelected && clip.isSelected()) { return clip; } } catch(e){}
            try { if (clip.selected === true) { return clip; } } catch(e){}
        }
    }

    // --- Strategy 3: Clip at CTI (playhead) position ---
    try {
        var cti = seq.getPlayerPosition();
        if (cti && cti.ticks !== undefined) {
            var ctiTicks = parseInt(cti.ticks, 10);
            // Check audio tracks at CTI
            numTracks = seq.audioTracks.numTracks;
            for (i = 0; i < numTracks; i++) {
                track = seq.audioTracks[i];
                numClips = track.clips.numItems;
                for (j = 0; j < numClips; j++) {
                    clip = track.clips[j];
                    try {
                        var startTicks = parseInt(clip.start.ticks, 10);
                        var endTicks   = parseInt(clip.end.ticks,   10);
                        if (ctiTicks >= startTicks && ctiTicks <= endTicks) { return clip; }
                    } catch(e){}
                }
            }
        }
    } catch(e){}

    // --- Strategy 4: First clip on any audio track ---
    numTracks = seq.audioTracks.numTracks;
    for (i = 0; i < numTracks; i++) {
        track = seq.audioTracks[i];
        if (track.clips.numItems > 0) {
            return track.clips[0];
        }
    }

    // --- Strategy 5: First clip on any video track ---
    numTracks = seq.videoTracks.numTracks;
    for (i = 0; i < numTracks; i++) {
        track = seq.videoTracks[i];
        if (track.clips.numItems > 0) {
            return track.clips[0];
        }
    }

    return null;
}

/**
 * Gets the file path from a Premiere Pro project item using multiple methods.
 */
function ppro_getPathFromProjectItem(projItem) {
    var path = "";
    try { path = projItem.getMediaPath(); if (path && path !== "") { return path; } } catch(e){}
    try { path = projItem.treePath; if (path && path !== "") { return path; } } catch(e){}
    try {
        // Try via media object
        if (projItem.media && projItem.media.filePath) { return projItem.media.filePath; }
    } catch(e){}
    return null;
}

/**
 * Main PPRO file info function.
 * Returns JSON: { fsName, name, size } or "ERROR:..."
 */
function ppro_getFileInfo() {
    try {
        var proj = app.project;
        if (!proj) { return "ERROR:No project open in Premiere Pro"; }

        var seq = proj.activeSequence;
        if (!seq) { return "ERROR:No active sequence. Double-click a sequence in the Project panel to open it."; }

        var clip = ppro_findClip(seq);

        if (!clip) {
            // Return diagnostic info to help debug
            var aTracks = seq.audioTracks ? seq.audioTracks.numTracks : 0;
            var vTracks = seq.videoTracks ? seq.videoTracks.numTracks : 0;
            var totalClips = 0;
            var t, i;
            for (i = 0; i < aTracks; i++) { t = seq.audioTracks[i]; totalClips += t.clips.numItems; }
            for (i = 0; i < vTracks; i++) { t = seq.videoTracks[i]; totalClips += t.clips.numItems; }
            return "ERROR:No clip found on timeline. Tracks: Audio=" + aTracks + ", Video=" + vTracks + ", Total clips=" + totalClips + ". Move the playhead over a clip or click a clip on the timeline.";
        }

        var projItem = clip.projectItem;
        if (!projItem) { return "ERROR:Could not access project item from clip '" + (clip.name || '?') + "'"; }

        var filePath = ppro_getPathFromProjectItem(projItem);
        if (!filePath) {
            return "ERROR:Could not get file path from clip '" + (projItem.name || clip.name || '?') + "'. Check if the media is online.";
        }

        var file = new File(filePath);
        if (!file.exists) {
            return "ERROR:File not found on disk: " + filePath;
        }

        var fileSize = file.length;
        if (fileSize > 200 * 1024 * 1024) { return "ERROR:File too large (max 200MB). File: " + file.name; }

        return JSON.stringify({ fsName: file.fsName, name: file.name, size: fileSize });

    } catch (e) {
        return "ERROR:Exception in ppro_getFileInfo: " + e.toString() + (e.line ? " (line " + e.line + ")" : "");
    }
}

// ==================== PREMIERE PRO: CAPTION CREATION ====================
function ppro_createCaptions(captionsJson, mode) {
    try {
        var proj = app.project;
        if (!proj) { return "ERROR:No project open"; }
        var seq = proj.activeSequence;
        if (!seq) { return "ERROR:No active sequence"; }

        var captions;
        try { captions = JSON.parse(captionsJson); }
        catch (pe) { return "ERROR:Invalid captions JSON - " + pe.toString(); }
        if (!captions || captions.length === 0) { return "ERROR:No captions to create"; }

        var ticksPerSecond = 254016000000;
        var created = 0;

        for (var i = 0; i < captions.length; i++) {
            var cap = captions[i];
            var startTicks = Math.round(cap.startTime * ticksPerSecond);
            var endTicks   = Math.round(cap.endTime   * ticksPerSecond);
            try {
                if (seq.captionTracks && seq.captionTracks.numTracks > 0) {
                    seq.captionTracks[0].addCaption(cap.text, startTicks, endTicks);
                    created++;
                } else if (typeof qe !== 'undefined' && qe.project) {
                    var idx = seq.videoTracks.numTracks > 0 ? seq.videoTracks.numTracks - 1 : 0;
                    qe.project.addTitle(cap.text, startTicks, endTicks, 0, idx);
                    created++;
                }
            } catch(capErr) {}
        }
        return "SUCCESS:" + created;
    } catch (e) { return "ERROR:" + e.toString(); }
}

function ppro_selectAllCaptions() {
    try {
        var seq = app.project.activeSequence;
        if (!seq) { return "ERROR:No active sequence"; }
        var i, j, track, clip, toSelect = [];
        for (i = 0; i < seq.videoTracks.numTracks; i++) {
            track = seq.videoTracks[i];
            for (j = 0; j < track.clips.numItems; j++) {
                clip = track.clips[j];
                if (clip.name && clip.name.indexOf("[AC]") !== -1) { toSelect.push(clip); }
            }
        }
        if (seq.captionTracks) {
            for (i = 0; i < seq.captionTracks.numTracks; i++) {
                track = seq.captionTracks[i];
                for (j = 0; j < track.clips.numItems; j++) { toSelect.push(track.clips[j]); }
            }
        }
        if (toSelect.length > 0) { seq.setSelection(toSelect); }
        return "SUCCESS:" + toSelect.length;
    } catch (e) { return "ERROR:" + e.toString(); }
}

function ppro_deleteAllCaptions() {
    try {
        var seq = app.project.activeSequence;
        if (!seq) { return "ERROR:No active sequence"; }
        var i, j, track, clip, toDelete = [];
        for (i = 0; i < seq.videoTracks.numTracks; i++) {
            track = seq.videoTracks[i];
            for (j = 0; j < track.clips.numItems; j++) {
                clip = track.clips[j];
                if (clip.name && clip.name.indexOf("[AC]") !== -1) { toDelete.push(clip); }
            }
        }
        if (seq.captionTracks) {
            for (i = 0; i < seq.captionTracks.numTracks; i++) {
                track = seq.captionTracks[i];
                for (j = 0; j < track.clips.numItems; j++) { toDelete.push(track.clips[j]); }
            }
        }
        var count = 0;
        for (i = 0; i < toDelete.length; i++) {
            try { toDelete[i].remove(false, false); count++; } catch(e){}
        }
        return "SUCCESS:" + count;
    } catch (e) { return "ERROR:" + e.toString(); }
}

function ppro_removePunctuation() {
    try {
        var seq = app.project.activeSequence;
        if (!seq) { return "ERROR:No active sequence"; }
        var i, j, track, clip, count = 0;
        for (i = 0; i < seq.videoTracks.numTracks; i++) {
            track = seq.videoTracks[i];
            for (j = 0; j < track.clips.numItems; j++) {
                clip = track.clips[j];
                if (clip.name && clip.name.indexOf("[AC]") !== -1) {
                    clip.name = clip.name.replace(/[.,!?;:'"()\-\[\]]/g, "");
                    count++;
                }
            }
        }
        return "SUCCESS:" + count;
    } catch (e) { return "ERROR:" + e.toString(); }
}

// ==================== HOST-AWARE MAIN FUNCTIONS ====================
// These are called directly by the main JS bundle (js/index.js).

function getFileInfo() {
    if (getHostApp() === "PPRO") { return ppro_getFileInfo(); }
    // After Effects path
    try {
        var comp = app.project.activeItem;
        if (!comp || !(comp instanceof CompItem)) { return "ERROR:No active composition"; }
        var audioLayer = null;
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            if (layer.selected && layer.hasAudio) { audioLayer = layer; break; }
        }
        if (!audioLayer) { return "ERROR:No audio layer selected"; }
        if (!audioLayer.source || !audioLayer.source.file) { return "ERROR:Audio layer has no source file"; }
        var file = audioLayer.source.file;
        if (!file.exists) { return "ERROR:File does not exist"; }
        var fileSize = file.length;
        if (fileSize > 200 * 1024 * 1024) { return "ERROR:File too large (max 200MB)"; }
        return JSON.stringify({ fsName: file.fsName, name: file.name, size: fileSize });
    } catch (e) { return "ERROR:" + e.toString(); }
}

function exportSelectedAudio() {
    if (getHostApp() === "PPRO") {
        var info = ppro_getFileInfo();
        if (info.indexOf("ERROR:") === 0) { return ""; }
        try { var obj = JSON.parse(info); return obj.fsName || ""; }
        catch (e) { return ""; }
    }
    // After Effects path
    try {
        var comp = app.project.activeItem;
        if (!(comp instanceof CompItem)) { return ""; }
        var selectedLayers = comp.selectedLayers;
        if (!selectedLayers || selectedLayers.length === 0) { return ""; }
        var layer = selectedLayers[0];
        if (!(layer instanceof AVLayer) || !layer.source || !layer.source.file) { return ""; }
        if (!layer.source.file.exists) { return ""; }
        return layer.source.file.fsName;
    } catch (error) { return ""; }
}

function testJSON() {
    try {
        if (typeof JSON === 'undefined') { return "ERROR:JSON is undefined"; }
        var testObj = {test: "value", number: 123};
        var jsonStr = JSON.stringify(testObj);
        var parsed = JSON.parse(jsonStr);
        if (parsed.test === "value" && parsed.number === 123) { return "SUCCESS:JSON is working correctly"; }
        return "ERROR:JSON parse/stringify mismatch";
    } catch (e) { return "ERROR:" + e.toString(); }
}

// ==================== DIAGNOSTIC FUNCTION ====================
/**
 * Returns a full diagnostic dump of the Premiere Pro timeline state.
 * Call this to debug issues.
 */
function ppro_diagnose() {
    try {
        var result = "HOST=" + getHostApp() + " | ";
        if (!app.project) { return result + "ERROR:No project"; }
        result += "PROJECT=" + app.project.name + " | ";
        var seq = app.project.activeSequence;
        if (!seq) { return result + "ERROR:No active sequence"; }
        result += "SEQ=" + seq.name + " | ";
        var aTracks = seq.audioTracks.numTracks;
        var vTracks = seq.videoTracks.numTracks;
        result += "TRACKS[A=" + aTracks + ",V=" + vTracks + "] | ";
        var clipDetails = "";
        var i, j, track, clip;
        for (i = 0; i < aTracks; i++) {
            track = seq.audioTracks[i];
            for (j = 0; j < track.clips.numItems; j++) {
                clip = track.clips[j];
                var sel = "?";
                try { sel = clip.isSelected() ? "Y" : "N"; } catch(e){ sel = "no_isSelected"; }
                var selProp = "?";
                try { selProp = clip.selected ? "Y" : "N"; } catch(e){ selProp = "no_selected"; }
                clipDetails += "A" + i + "C" + j + "[" + clip.name + ",sel=" + sel + ",selP=" + selProp + "] ";
            }
        }
        for (i = 0; i < vTracks; i++) {
            track = seq.videoTracks[i];
            for (j = 0; j < track.clips.numItems; j++) {
                clip = track.clips[j];
                var sel2 = "?";
                try { sel2 = clip.isSelected() ? "Y" : "N"; } catch(e2){ sel2 = "no_isSelected"; }
                clipDetails += "V" + i + "C" + j + "[" + clip.name + ",sel=" + sel2 + "] ";
            }
        }
        result += "CLIPS=" + (clipDetails || "NONE");
        return result;
    } catch (e) {
        return "DIAGNOSE_ERROR:" + e.toString() + (e.line ? "@line" + e.line : "");
    }
}

// ==================== DISPATCHERS ====================
function dispatchGetFileInfo() { return getFileInfo(); }
function dispatchExportSelectedAudio() { return exportSelectedAudio(); }
