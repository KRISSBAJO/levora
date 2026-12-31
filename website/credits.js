export function mountCredits(root) {
  const records = [
    ...[['Trumpet','trumpet'],['Vintage alto saxophone','vintage-alto-saxophone']].map(([name,id])=>[
      name+' (3D model)', 'Mint', 'https://mint.gg/free-3d-models/'+id, 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Adapted for the interactive concert stage.'
    ]),
    ['Alto sax, soprano sax and flute', 'Lawrence Fritts, University of Iowa Electronic Music Studios', 'https://theremin.music.uiowa.edu/MIS.html', 'Unrestricted use', 'https://theremin.music.uiowa.edu/MIS.html', 'Individual vibrato notes, trimmed and normalized at 32 kHz.'],
    ['Tenor sax and tubular bells', 'Versilian Community Sample Library', 'https://github.com/sgossner/VCSL', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Tenor non-vibrato and Tubular Bells 1, trimmed and balanced at 32 kHz.'],
    ['Pipe organ and percussion', 'Versilian Community Sample Library', 'https://github.com/sgossner/VCSL', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Quiet pipe organ, conga, quinto, tumba, bongos, agogo bells, tambourine and large shaker. Shaker doubles the shekere part. Trimmed and balanced at 32 kHz.'],
    ['Violin and cello sections', 'Versilian Studios - VSCO 2 Community Edition', 'https://github.com/sgossner/VSCO-2-CE', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Sustained vibrato recordings with crossfaded loops, 32 kHz mono.'],
    ['Staccato trumpet', 'Versilian Studios · VSCO 2 Community Edition', 'https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e/Brass/Trumpet/stac', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Two takes per pitch, trimmed, level balanced and converted to mono at 32 kHz.'],
    ['Concert grand (Keys Studio)', 'Salamander Grand Piano V3 by Alexander Holm', 'https://archive.org/details/SalamanderGrandPianoV3', 'CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/', 'A Yamaha C5 grand. Changed for Levora: five of its sixteen loudness levels, trimmed, retuned, level balanced, given looped tails and encoded as Opus; its key, pedal and string release sounds trimmed, level balanced and packed into one file.'],
    ['Electric guitar (Guitar Studio)', 'FreePats project', 'https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Clean electric guitar, recorded direct. Selected soft and hard plucks trimmed, retuned, level balanced, given looped tails and encoded as Opus. The amplifier and pedals are Levora\'s own.'],
    ['Nylon guitar (Guitar Studio)', 'FreePats project', 'https://freepats.zenvoid.org/Guitar/acoustic-guitar.html', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Spanish classical guitar. Selected notes trimmed, retuned, level balanced and encoded as Opus.'],
    ['Acoustic guitar (Guitar Studio)', 'Martin HD-28 by Jeff Learman', 'https://github.com/sfzinstruments/Discord-SFZ-GM-Bank', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Steel-string notes level balanced, retuned and packed into one file.'],
    ['Alto saxophone (Sax Studio)', 'Karoryfer Samples · Weresax', 'https://github.com/sfzinstruments/karoryfer.weresax', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Sustained notes trimmed, retuned, level balanced, looped and encoded as Opus. The tone, breath and effects are Levora\'s own.'],
    ['Tenor and soprano saxophone (Sax Studio)', 'Versilian Studios · VCSL', 'https://github.com/sgossner/VCSL', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Tenor saxophone and saxello. Sustained notes trimmed, retuned, level balanced, looped and encoded as Opus.'],
    ['Trumpet, open and muted (Trumpet Studio)', 'Versilian Studios · VSCO 2 Community Edition', 'https://github.com/sgossner/VSCO-2-CE', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Sustained and short notes trimmed, retuned, level balanced, looped and encoded as Opus.'],
    ['Studio instruments', 'Frank Wen · FluidR3 GM / MIDI.js Soundfonts by Gleitz', 'https://gleitz.github.io/midi-js-soundfonts/', 'CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/', 'Selected piano, electric piano, guitar, muted electric guitar, bass, trumpet and trombone notes. Trimmed, normalized and resampled to 32 kHz mono for Levora.'],
    ['Acoustic drums', 'Versilian Studios · Virtuosity Jazz via drumkit-kits', 'https://github.com/backmeupplz/drumkit-kits/tree/04c2ad754456ce48c75b01e8a508ed73a2ec082c/virtuosity-jazz', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Selected drum hits trimmed, normalized and resampled for Levora.'],
    ['Talking drum', 'Bamidele S. Ajayi', 'https://commons.wikimedia.org/wiki/File:The_sound_of_the_talking_drum_when_its_been_played.ogg', 'CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/', 'The sound of the talking drum when its been played.ogg · Wikimedia Commons. Levora trimmed, normalized and pitch-adjusted the samples. The license covers both the original and the edits.'],
    ['Manrope', 'The Manrope Project Authors', 'https://github.com/googlefonts/manrope', 'SIL OFL 1.1', 'https://openfontlicense.org/open-font-license-official-text/', 'Interface typeface'],
    ['Instrument Serif', 'The Instrument Serif Project Authors', 'https://github.com/Instrument/instrument-serif', 'SIL OFL 1.1', 'https://openfontlicense.org/open-font-license-official-text/', 'Display typeface'],
    ['Demucs', 'Meta AI Research', 'https://github.com/facebookresearch/demucs', 'Project license', 'https://github.com/facebookresearch/demucs/blob/main/LICENSE', 'Music source separation'],
    ['Demucs Web', 'timcsy', 'https://huggingface.co/timcsy/demucs-web-onnx', 'Runtime source', 'https://github.com/timcsy/demucs-web', 'HTDemucs ONNX conversion and browser processor'],
    ['PDF.js', 'Mozilla', 'https://mozilla.github.io/pdf.js/', 'Apache-2.0', 'https://github.com/mozilla/pdf.js/blob/master/LICENSE', 'Reading chord books'],
    ['ONNX Runtime', 'Microsoft', 'https://onnxruntime.ai/', 'MIT', 'https://github.com/microsoft/onnxruntime/blob/main/LICENSE', 'Offline inference'],
    ['FFT.js', 'Fedor Indutny', 'https://github.com/indutny/fft.js', 'MIT', 'https://github.com/indutny/fft.js', 'Frequency analysis'],
    ['Three.js', 'three.js authors', 'https://threejs.org/', 'MIT', 'https://github.com/mrdoob/three.js/blob/dev/LICENSE', 'Interactive drum kit']
  ]
  const input = document.createElement('input')
  input.type = 'search'
  input.placeholder = 'Search sounds, creators or licenses'
  input.setAttribute('aria-label', 'Search credits')
  const list = document.createElement('div')
  root.replaceChildren(input,list)
  function render() {
    list.replaceChildren()
    for (const row of records) {
      if (!row.join(' ').toLowerCase().includes(input.value.toLowerCase().trim())) continue
      const [name,by,url,license,terms,notes] = row
      const card = document.createElement('article')
      const title = document.createElement('h2')
      title.textContent = name
      const detail = document.createElement('p')
      detail.textContent = notes
      card.append(title,detail)
      for (const [text,href] of [[by,url],[license,terms]]) {
        const link = document.createElement('a')
        Object.assign(link,{textContent:text,href,target:'_blank',rel:'noopener'})
        card.append(link)
      }
      list.append(card)
    }
    if (!list.childElementCount) list.textContent = 'No matching credits.'
  }
  input.oninput = render
  render()
}
