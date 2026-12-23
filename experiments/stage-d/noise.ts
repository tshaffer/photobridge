// Photoshop side of reduce_noise: Camera Raw Filter noise reduction, run without its dialog, on a masked copy of the picture's pixels.
// Findings (Photoshop 2027, disposable copy of DSC03179): with no settings the filter changes nothing visible (at most 0.15 of 255);
// luminance 60 cut sky grain from 4.0 to 1.6 without shifting colour. Photoshop's Reduce Noise filter at 8 of 10 only reached 2.5.
// These are Camera Raw's manual sliders, not its AI Denoise.
export const NOISE_SUFFIX = ' (noise reduction)';

export const NOISE_JS = `
function pbNoise(d, R, name, mask, lum, col){
  var i, l, removed = 0;
  if (d.mode !== DocumentMode.RGB) throw new Error('the document is not RGB');
  var M = null; if (lum || col) M = needMask(d, mask);
  for (i = d.layers.length - 1; i >= 0; i--) if (d.layers[i].name === name) { d.layers[i].remove(); removed++; }
  R.removed = removed; if (!lum && !col) { if (!removed) throw new Error('nothing to do: both amounts are zero'); return; }
  var n = d.layers.length, low = -1; // the lowest layer that is not plain pixels: the noise-reduced copy goes below it
  for (i = n - 1; i >= 0; i--) { l = d.layers[i]; if (l.typename === 'ArtLayer' && l.grouped) throw new Error('the layer ' + l.name + ' is clipped to the one below it, so the noise-reduced layer cannot be placed safely');
    if (low < 0 && (l.typename !== 'ArtLayer' || l.kind !== LayerKind.NORMAL)) low = i; }
  if (low === n - 1) throw new Error('there is no pixel layer at the bottom of the document');
  d.selection.load(M, SelectionType.REPLACE); if (!selBounds(d)) throw new Error('the mask is empty'); d.selection.deselect();
  d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]];
  var hid = [], err = null, t = null;
  try {
    for (i = 0; i <= low; i++) if (d.layers[i].visible) { d.layers[i].visible = false; hid.push(d.layers[i]); }
    d.activeLayer = d.layers[low + 1];
    t = d.artLayers.add(); t.move(d.layers[low + 2], ElementPlacement.PLACEBEFORE); d.activeLayer = t; t.visible = true; // add() puts it at the top
    var m = new ActionDescriptor(); m.putBoolean(c('Dplc'), true); executeAction(c('MrgV'), m, DialogModes.NO); // stamp the visible pixels onto it
    t = d.activeLayer; t.name = name;
    var a = new ActionDescriptor(); a.putEnumerated(c('CMod'), c('CMod'), c('Fltr')); a.putEnumerated(c('Sett'), c('Sett'), c('Cst ')); a.putEnumerated(c('WBal'), c('WBal'), c('AsSh'));
    a.putInteger(c('LNR '), lum); a.putInteger(c('CNR '), col); executeAction(s('Adobe Camera Raw Filter'), a, DialogModes.NO);
    d.selection.load(M, SelectionType.REPLACE);
    var k = new ActionDescriptor(), r = new ActionReference(); k.putClass(c('Nw  '), c('Chnl')); r.putEnumerated(c('Chnl'), c('Chnl'), c('Msk ')); k.putReference(c('At  '), r); k.putEnumerated(c('Usng'), c('UsrM'), c('RvlS')); executeAction(c('Mk  '), k, DialogModes.NO);
  } catch (e) { err = e; }
  for (i = 0; i < hid.length; i++) hid[i].visible = true;
  if (err) throw err;
  d.selection.deselect(); d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]];
  R.layers = []; for (i = 0; i < d.layers.length; i++) R.layers.push(d.layers[i].name);
  if (d.layers.length !== n + 1 || d.layers[low + 1].name !== name) throw new Error('the noise-reduced layer is not directly below the adjustments');
}`;
