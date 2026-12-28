<!-- NOTICES.md -->
<!-- Third-party notices of the local voice of the desktop packages (3.6, lot 12): the two engines, the four libraries of Visual C++, the three voices and the library of VOICEVOX, with their licences and attributions, and the optional pack VOICEVOX Nemo that no package ships; read by build/third-party-notices.mjs, which writes it at the end of the notices of the product -->

# THIRD-PARTY SOFTWARE NOTICES AND LICENSES - LOCAL VOICE COMPONENTS (TOPOGENIA 3.6)

This file contains the third-party software notices, copyright statements, redistribution terms, and full license texts for the offline voice synthesis components distributed with Topogenia 3.6.

Package distribution scope:
- **Desktop ZIP archive and Microsoft Store package:** The desktop ZIP archive and the Microsoft Store package ship `pocket-tts.exe`, `piper-plus-cli.exe`, four Microsoft Visual C++ runtime libraries version 14.44 (`FileVersion` `14.44.35211.0`), the Japanese, French, and English voices, and the VOICEVOX library (`voicevox_core.dll` and `voicevox_onnxruntime.dll` in `voice/voicevox/`, with `licenses/voicevox_onnxruntime-third-party-notices.html`), which reads the optional VOICEVOX Nemo voices of the video export.
- **Rust crates:** The copyright notices and license texts of the 713 Rust crates linked in `pocket-tts.exe`, `piper-plus-cli.exe`, and `voicevox_core.dll` are shipped beside this file as `licenses/voice-rust-crates-notices.txt`.
- **Optional VOICEVOX Nemo data pack:** Not shipped. The user deposits it (Part 2).
- **Server package:** The Server package ships none of the voice components.
- **Downloads:** The product downloads nothing.

Structure of this document:
- **Part 1** - Components shipped in the Topogenia 3.6 desktop ZIP archive and Microsoft Store package (`piper-plus-cli.exe`, `pocket-tts.exe`, four Microsoft Visual C++ 14.44 runtime libraries, the Japanese, French, and English default voice models and embeddings, and the VOICEVOX library; none of these components are shipped in the Server package).
- **Part 2** - The optional VOICEVOX Nemo Japanese video-export data pack (`n0.vvm` and the Open JTalk dictionary), which no package ships: described for the user who deposits it.
- **Part 3** - Creative Commons Attribution 4.0 (CC BY 4.0) and CC0 1.0 modification status and attribution matrix for all shipped voice models and voice embeddings.
- **Part 4** - Mozilla Public License Version 2.0 (MPL-2.0): covered crates, source-code access requirements, and full license text.

---

## PART 1 - COMPONENTS SHIPPED IN THE DESKTOP ZIP ARCHIVE AND MICROSOFT STORE PACKAGE (EXCLUDED FROM THE SERVER PACKAGE)

The desktop ZIP archive and the Microsoft Store package ship `piper-plus-cli.exe`, `pocket-tts.exe`, four Microsoft Visual C++ runtime libraries version 14.44, the Japanese (`ja`), French (`fr`), and English (`en`) voices, and the VOICEVOX library (Section 1.7). The Server package ships none of the voice components.

### 1.1 Piper Plus (`piper-plus-cli.exe`, v2.1.0 / CLI 0.5.4)

- **Upstream repository:** https://github.com/ayutaz/piper-plus (tag `v2.1.0`)
- **Binary SHA-256:** `c63b40110f4a7d722cb568aa689ba271afac9d162bb89b64515e6fc66911fbf3` (`89,205,760` bytes, unmodified official release binary from `piper-plus-rs-cli-win-x64.zip`)
- **Copyright holders:** Michael Hansen (2022); ayutaz (2025)
- **License:** MIT License
- **Primary source:** https://raw.githubusercontent.com/ayutaz/piper-plus/v2.1.0/LICENSE.md
- **Note:** `eSpeak-ng` is not linked. Japanese grapheme-to-phoneme conversion uses `piper-plus-g2p` (v0.5.4, MIT) and `jpreprocess` (v0.9.1, BSD-3-Clause).

```text
MIT License

Copyright (c) 2022 Michael Hansen
Copyright (c) 2025 ayutaz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

#### 1.1.1 `piper-plus-g2p` (v0.5.4, workspace crate of `ayutaz/piper-plus@v2.1.0`)

- **Upstream source:** https://github.com/ayutaz/piper-plus/tree/v2.1.0/src/rust/piper-plus-g2p
- **Crate manifest:** https://raw.githubusercontent.com/ayutaz/piper-plus/v2.1.0/src/rust/piper-plus-g2p/Cargo.toml (`license.workspace = true`, `authors.workspace = true`)
- **Workspace manifest:** https://raw.githubusercontent.com/ayutaz/piper-plus/v2.1.0/src/rust/Cargo.toml (`version = "0.5.4"`, `license = "MIT"`, `authors = ["ayousanz"]`)
- **Copyright holders:** ayousanz / ayutaz (and Michael Hansen per repository root `LICENSE.md`)
- **License:** MIT License (inherits repository root `LICENSE.md` reproduced verbatim in Section 1.1 above; no separate `LICENSE` file exists in `src/rust/piper-plus-g2p/`).

#### 1.1.2 Lindera (v0.30.0, statically linked via `jpreprocess` v0.9.1)

- **Upstream repository:** https://github.com/lindera/lindera (tag `v0.30.0`)
- **Copyright holders:** 2019 by the project authors, as listed in the `AUTHORS` file below
- **License:** MIT License
- **Primary sources:**
  - https://raw.githubusercontent.com/lindera/lindera/v0.30.0/LICENSE
  - https://raw.githubusercontent.com/lindera/lindera/v0.30.0/AUTHORS

```text
MIT License

Copyright (c) 2019 by the project authors, as listed in the AUTHORS file.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

`AUTHORS` (tag `v0.30.0`):

```text
# This is the list of authors of lindera for copyright purposes.
Paul Masurel
Minoru Osuka
Jun Ohtani
@ikawaha
Tomoko Uchida
Abe Tomoaki
KITAITI Makoto
Yuta Hinokuma
@ManyTheFish
Clément Renault
@mochi33i
Jacob Lindahl
@BlueGreenMagick
Tokuhiro Matsuno
Kazuki Matsumoto
```

#### 1.1.3 Microsoft ONNX Runtime (v1.31 target API, statically linked in `piper-plus-cli.exe` via `ort` / `ort-sys` v2.0.0-rc.15)

- **Version:** ONNX Runtime C++ core (`v1.31` API targeted and prebuilt via `ort-sys` `v2.0.0-rc.15`, locked in `ayutaz/piper-plus@v2.1.0/src/rust/Cargo.lock`)
- **Upstream repository:** https://github.com/microsoft/onnxruntime
- **Copyright holder:** Microsoft Corporation
- **License:** MIT License
- **Primary source:** https://raw.githubusercontent.com/microsoft/onnxruntime/main/LICENSE

```text
MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

#### 1.1.4 `ort` Rust Bindings (v2.0.0-rc.15, statically linked in `piper-plus-cli.exe`)

- **Upstream repository:** https://github.com/pykeio/ort (tag `v2.0.0-rc.15`)
- **Copyright holders:** pyke.io (2023-2026); Nicolas Bigaouette (2020)
- **License:** Dual-licensed `MIT OR Apache-2.0` (used under the MIT License option)
- **Primary source:** https://raw.githubusercontent.com/pykeio/ort/v2.0.0-rc.15/LICENSE-MIT

```text
MIT License

Copyright (c) 2023-2026 pyke.io
Copyright (c) 2020 Nicolas Bigaouette

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

#### 1.1.5 `jpreprocess` and `jpreprocess-naist-jdic` (v0.9.1, statically linked in `piper-plus-cli.exe`)

- **Upstream repository:** https://github.com/jpreprocess/jpreprocess (tag `v0.9.1`)
- **Copyright holder:** JPreprocess Team (2022)
- **License:** BSD 3-Clause License
- **Primary source:** https://raw.githubusercontent.com/jpreprocess/jpreprocess/v0.9.1/LICENSE

```text
BSD 3-Clause License

Copyright (c) 2022 by JPreprocess Team.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

#### 1.1.6 Open JTalk (v1.11; NJD / JPCommon algorithms ported in `jpreprocess` v0.9.1, shipped with the Japanese engine)

- **Scope:** Open JTalk (`v1.11`) algorithms ported in `jpreprocess` (`v0.9.1`), shipped with the Japanese engine (`piper-plus-cli.exe`).
- **Upstream repository:** https://github.com/r9y9/open_jtalk (version `1.11`)
- **Copyright holder:** Nagoya Institute of Technology, Department of Computer Science (HTS Working Group, 2008-2018)
- **License:** BSD 3-Clause License
- **Primary source:** https://raw.githubusercontent.com/r9y9/open_jtalk/master/src/COPYING

```text
/* ----------------------------------------------------------------- */
/*           The Japanese TTS System "Open JTalk"                    */
/*           developed by HTS Working Group                          */
/*           http://open-jtalk.sourceforge.net/                      */
/* ----------------------------------------------------------------- */
/*                                                                   */
/*  Copyright (c) 2008-2014  Nagoya Institute of Technology          */
/*                           Department of Computer Science          */
/*                                                                   */
/* All rights reserved.                                              */
/*                                                                   */
/* Redistribution and use in source and binary forms, with or        */
/* without modification, are permitted provided that the following   */
/* conditions are met:                                               */
/*                                                                   */
/* - Redistributions of source code must retain the above copyright  */
/*   notice, this list of conditions and the following disclaimer.   */
/* - Redistributions in binary form must reproduce the above         */
/*   copyright notice, this list of conditions and the following     */
/*   disclaimer in the documentation and/or other materials provided */
/*   with the distribution.                                          */
/* - Neither the name of the HTS working group nor the names of its  */
/*   contributors may be used to endorse or promote products derived */
/*   from this software without specific prior written permission.   */
/*                                                                   */
/* THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND            */
/* CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,       */
/* INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF          */
/* MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE          */
/* DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS */
/* BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,          */
/* EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED   */
/* TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,     */
/* DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON */
/* ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,   */
/* OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY    */
/* OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE           */
/* POSSIBILITY OF SUCH DAMAGE.                                       */
/* ----------------------------------------------------------------- */
```

#### 1.1.7 MeCab (v0.996; morphological analysis algorithms and dictionary format ported via Open JTalk v1.11 in `jpreprocess` v0.9.1, shipped with the Japanese engine)

- **Scope:** MeCab (`v0.996`) morphological analysis algorithms and dictionary conventions from Open JTalk (`v1.11`), shipped in the Japanese engine (`piper-plus-cli.exe` via `jpreprocess` / `lindera`).
- **Upstream source:** https://raw.githubusercontent.com/r9y9/open_jtalk/master/src/mecab/COPYING (MeCab `0.996`)
- **Copyright holders:** Taku Kudo (2001-2008); Nippon Telegraph and Telephone Corporation (2004-2008)
- **License:** BSD 3-Clause License (and Open JTalk header notice)

```text
Copyright (c) 2001-2008, Taku Kudo
Copyright (c) 2004-2008, Nippon Telegraph and Telephone Corporation
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are
permitted provided that the following conditions are met:

 * Redistributions of source code must retain the above
   copyright notice, this list of conditions and the
   following disclaimer.

 * Redistributions in binary form must reproduce the above
   copyright notice, this list of conditions and the
   following disclaimer in the documentation and/or other
   materials provided with the distribution.

 * Neither the name of the Nippon Telegraph and Telegraph Corporation
   nor the names of its contributors may be used to endorse or
   promote products derived from this software without specific
   prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED
WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A
PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR
TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF
ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

/* ----------------------------------------------------------------- */
/*           The Japanese TTS System "Open JTalk"                    */
/*           developed by HTS Working Group                          */
/*           http://open-jtalk.sourceforge.net/                      */
/* ----------------------------------------------------------------- */
/*                                                                   */
/*  Copyright (c) 2008-2014  Nagoya Institute of Technology          */
/*                           Department of Computer Science          */
/*                                                                   */
/* All rights reserved.                                              */
/*                                                                   */
/* Redistribution and use in source and binary forms, with or        */
/* without modification, are permitted provided that the following   */
/* conditions are met:                                               */
/*                                                                   */
/* - Redistributions of source code must retain the above copyright  */
/*   notice, this list of conditions and the following disclaimer.   */
/* - Redistributions in binary form must reproduce the above         */
/*   copyright notice, this list of conditions and the following     */
/*   disclaimer in the documentation and/or other materials provided */
/*   with the distribution.                                          */
/* - Neither the name of the HTS working group nor the names of its  */
/*   contributors may be used to endorse or promote products derived */
/*   from this software without specific prior written permission.   */
/*                                                                   */
/* THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND            */
/* CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,       */
/* INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF          */
/* MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE          */
/* DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS */
/* BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,          */
/* EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED   */
/* TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,     */
/* DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON */
/* ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,   */
/* OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY    */
/* OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE           */
/* POSSIBILITY OF SUCH DAMAGE.                                       */
/* ----------------------------------------------------------------- */
```

#### 1.1.8 MeCab NAIST-JDIC (v0.6.1-20090630 / Open JTalk v1.11 dictionary embedded in `jpreprocess-naist-jdic` v0.9.1)

- **Version:** NAIST Japanese Dictionary `0.6.1-20090630` as extended for Open JTalk `1.11` and packaged in `jpreprocess-naist-jdic` `v0.9.1` (shipped inside `piper-plus-cli.exe`)
- **Upstream source:** https://raw.githubusercontent.com/r9y9/open_jtalk/master/src/mecab-naist-jdic/COPYING
- **Copyright holder:** Nara Institute of Science and Technology, Japan (2009)
- **License:** BSD 3-Clause License

```text
Copyright (c) 2009, Nara Institute of Science and Technology, Japan.

All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

Redistributions of source code must retain the above copyright notice,
this list of conditions and the following disclaimer.
Redistributions in binary form must reproduce the above copyright
notice, this list of conditions and the following disclaimer in the
documentation and/or other materials provided with the distribution.
Neither the name of the Nara Institute of Science and Technology
(NAIST) nor the names of its contributors may be used to endorse or
promote products derived from this software without specific prior
written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR
CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

/* ----------------------------------------------------------------- */
/*           The Japanese TTS System "Open JTalk"                    */
/*           developed by HTS Working Group                          */
/*           http://open-jtalk.sourceforge.net/                      */
/* ----------------------------------------------------------------- */
/*                                                                   */
/*  Copyright (c) 2008-2014  Nagoya Institute of Technology          */
/*                           Department of Computer Science          */
/*                                                                   */
/* All rights reserved.                                              */
/*                                                                   */
/* Redistribution and use in source and binary forms, with or        */
/* without modification, are permitted provided that the following   */
/* conditions are met:                                               */
/*                                                                   */
/* - Redistributions of source code must retain the above copyright  */
/*   notice, this list of conditions and the following disclaimer.   */
/* - Redistributions in binary form must reproduce the above         */
/*   copyright notice, this list of conditions and the following     */
/*   disclaimer in the documentation and/or other materials provided */
/*   with the distribution.                                          */
/* - Neither the name of the HTS working group nor the names of its  */
/*   contributors may be used to endorse or promote products derived */
/*   from this software without specific prior written permission.   */
/*                                                                   */
/* THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND            */
/* CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,       */
/* INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF          */
/* MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE          */
/* DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS */
/* BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,          */
/* EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED   */
/* TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,     */
/* DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON */
/* ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,   */
/* OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY    */
/* OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE           */
/* POSSIBILITY OF SUCH DAMAGE.                                       */
/* ----------------------------------------------------------------- */
```

#### 1.1.9 MPL-2.0 and Permissive Rust Crates in `piper-plus-cli.exe`

- `piper-plus-cli.exe` statically links **4 unmodified MPL-2.0 crates** (`symphonia`, `symphonia-bundle-mp3`, `symphonia-core`, `symphonia-metadata`, all version `0.5.5`). See **Part 4** for source-code access requirements and the full MPL-2.0 license text.
- All other 400 Rust crates in `piper-plus@v2.1.0` (pinned by exact name, version, and crates.io SHA-256 checksum in https://raw.githubusercontent.com/ayutaz/piper-plus/v2.1.0/src/rust/Cargo.lock, 404 packages total, including `r-efi` used under its `MIT` / `Apache-2.0` option and `webpki-roots` under `CDLA-Permissive-2.0`) are distributed under permissive licenses (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `0BSD`, `ISC`, `Zlib`, `CC0-1.0`, `Unlicense`, `Unicode-3.0`, `BSL-1.0`, `CDLA-Permissive-2.0`). Zero exclusive GPL, AGPL, or LGPL crates are linked. Their copyright notices and license texts are in `licenses/voice-rust-crates-notices.txt`.

---

### 1.2 Kyutai Pocket TTS (`pocket-tts.exe`, v4.0.1 / CLI 3.3.0)

- **Upstream repository:** https://github.com/kyutai-labs/pocket-tts (tag `v4.0.1`)
- **Binary SHA-256:** `813cabfc2f8fc7a4e5310deda6025426b3164610dd9f3c3098a6078e5cc1895a` (`22,080,000` bytes, unmodified official release binary from `pocket-tts-3.3.0-x86_64-pc-windows-msvc.zip`)
- **Copyright holder:** Kyutai
- **License:** MIT License
- **Primary source:** https://raw.githubusercontent.com/kyutai-labs/pocket-tts/v4.0.1/LICENSE

```text
Copyright (c) Kyutai

Permission is hereby granted, free of charge, to any
person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the
Software without restriction, including without
limitation the rights to use, copy, modify, merge,
publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software
is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice
shall be included in all copies or substantial portions
of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF
ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED
TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR
IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

#### 1.2.1 `ptts` (`xn-ptts`) Model Inference Library (v0.4.0-rc.3, statically linked in `pocket-tts.exe`)

- **Version:** `v0.4.0-rc.3` (pinned at commit `7efa26973f81bba42cf2ace8da2c1eb9b605d54d` in `kyutai-labs/pocket-tts@v4.0.1/rust/Cargo.lock`)
- **Upstream repositories:** https://github.com/gabrieldemarmiesse/xn-ptts (commit `7efa26973f81bba42cf2ace8da2c1eb9b605d54d`), forked from https://github.com/gradium-ai/xn-ptts (`repository` declared in `Cargo.toml`) and built on `xn` (`v0.2.x`, https://github.com/LaurentMazare/xn)
- **Authors and copyright holders:** Gradium (`gradium-ai`), Laurent Mazare, Gabriel de Marmiesse (Kyutai), and `xn-ptts` contributors (identified from upstream repository ownership, `Cargo.toml`, and commit metadata; the upstream `LICENSE-MIT` file omits a header line, which is supplied explicitly below)
- **License:** Dual-licensed `MIT OR Apache-2.0` (used under the MIT License option)
- **Primary source:** https://raw.githubusercontent.com/gabrieldemarmiesse/xn-ptts/7efa26973f81bba42cf2ace8da2c1eb9b605d54d/LICENSE-MIT

```text
Copyright (c) 2025-2026 Gradium (gradium-ai), Laurent Mazare, Gabriel de Marmiesse (Kyutai), and xn-ptts contributors

Permission is hereby granted, free of charge, to any
person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the
Software without restriction, including without
limitation the rights to use, copy, modify, merge,
publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software
is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice
shall be included in all copies or substantial portions
of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF
ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED
TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR
IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

#### 1.2.2 MPL-2.0 and Permissive Rust Crates in `pocket-tts.exe`

- `pocket-tts.exe` statically links **18 unmodified MPL-2.0 crates** (`symphonia` and 15 `symphonia-*` crates `0.5.5`, `colored 3.1.1`, `option-ext 0.2.0`). See **Part 4** for the complete crate list, source-code access requirements, and full MPL-2.0 text.
- All other 442 Rust crates in `pocket-tts@v4.0.1` (pinned by exact name, version, and SHA-256 checksum in https://raw.githubusercontent.com/kyutai-labs/pocket-tts/v4.0.1/rust/Cargo.lock, 460 packages total, including `r-efi` used under its `MIT` / `Apache-2.0` option) are distributed under permissive licenses (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `Zlib`, `CC0-1.0`, `Unlicense`, `Unicode-3.0`, `BSL-1.0`, `CDLA-Permissive-2.0`). Zero exclusive GPL, AGPL, or LGPL crates are linked. Their copyright notices and license texts are in `licenses/voice-rust-crates-notices.txt`.

---

### 1.3 Microsoft Visual C++ 2015-2022 Redistributable Runtime DLLs (Version 14.44, App-Local)

- **Version:** Microsoft Visual C++ 2015-2022 x64 CRT Redistributable version **14.44** (binary `FileVersion` and `ProductVersion`: `14.44.35211.0`, unmodified retail object code signed by Microsoft Corporation, copied from Visual Studio 2022 redistributable directory `VC\Redist\MSVC\14.44.35112\x64\Microsoft.VC143.CRT`).
- **Copyright:** Copyright (c) Microsoft Corporation. All rights reserved.
- **Files deployed app-local alongside the shipped engines (desktop ZIP archive and Microsoft Store package only; not shipped in the Server package):**

| File | FileVersion / ProductVersion | Size (bytes) | SHA-256 (unmodified from `Microsoft.VC143.CRT`) |
|---|---:|---:|---|
| `vcruntime140.dll` | `14.44.35211.0` | `124,544` | `d5e4d9a3e835fa679450145d6a7d94e36573a509317111904d9b3712c30d9066` |
| `vcruntime140_1.dll` | `14.44.35211.0` | `49,792` | `1f2d41c4aa5db0bc33ebf7b66d72943a817d7ce6cbe880502a9403823633093f` |
| `msvcp140.dll` | `14.44.35211.0` | `557,728` | `0f885b509a685d2bbfa652fed26b5fb31d88fbdab0a978c641d1c7b8aa460aa9` |
| `msvcp140_1.dll` | `14.44.35211.0` | `35,952` | `bfad5aef4c63a669e3c140655cdfdf395b6c979b400a447bd5dcb65ed8826c3d` |

#### Applicable Redistribution Clauses Permitting App-Local Delivery

1. **Microsoft Software License Terms for Visual Studio 2022, Section 4 ("DISTRIBUTABLE CODE")**
   - Primary source: https://visualstudio.microsoft.com/license-terms/vs2022-ga-community/ (official DOCX: `Visual-Studio-2022-Community-License-EN-3-1.docx`; equivalent Distributable Code terms apply to validly licensed Visual Studio 2022 Professional and Enterprise editions via https://visualstudio.microsoft.com/license/terms/)
   - Verbatim excerpt:

```text
DISTRIBUTABLE CODE. The software contains code that you may distribute in
applications you develop as described in this Section. For purposes of this
Section 4, the term "distribution" also means deployment of your applications
for third parties to access over the Internet.

Right to Use and Distribute. The code and text files listed below are
"Distributable Code".
- Distributable List. You may copy and distribute the object code form of
  code listed on the Distributable List located at
  https://aka.ms/vs/17/redistribution.
- Third Party Distribution. You may permit distributors of your applications
  to copy and distribute the Distributable Code as part of those applications.

Distribution Requirements. For any Distributable Code you distribute, you must:
- add significant primary functionality to it in your applications; and
- require distributors and external end users to agree to terms that protect
  the Distributable Code at least as much as this agreement.

Distribution Restrictions. You may not:
- distribute components or runtimes that are marked "Preview", "Pre-release"
  or "Beta";
- use Microsoft's trademarks in your applications' names or in a way that
  suggests your applications come from or are endorsed by Microsoft; or
- modify or distribute the source code of any Distributable Code so that any
  part of it becomes subject to an Excluded License.
```

2. **Visual Studio 2022 Distributable Code List ("REDIST.txt"), Section "Visual C++ Runtime Files"**
   - Primary source: https://aka.ms/vs/17/redistribution (resolves to https://learn.microsoft.com/en-us/visualstudio/releases/2022/redistribution)
   - Verbatim excerpt:

```text
Subject to the License Terms for the software, you may copy and distribute with
your program any of the files within the following folder and its subfolders
except as noted below. You may not modify these files.

[VisualStudioFolder]\VC\redist

The same Visual C++ Runtime Redistributable package is available from Latest
supported Visual C++ Redistributable downloads and Download Visual Studio Tools.
Distribution of the Visual C++ Runtime Redistributable package, merge modules,
and individual binaries obtained from those pages is limited to licensed Visual
Studio users and is subject to its license terms.

Note: You may not distribute the contents of the following folders:
[VisualStudioFolder]\VC\Redist\MSVC\[version]\debug_nonredist
[VisualStudioFolder]\VC\Redist\MSVC\[version]\onecore\debug_nonredist
```

3. **Microsoft C++ Deployment Documentation (App-Local Placement Next to Executable)**
   - Primary sources:
     - https://learn.microsoft.com/en-us/cpp/windows/determining-which-dlls-to-redistribute
     - https://learn.microsoft.com/en-us/cpp/windows/deployment-in-visual-cpp
   - Verbatim excerpt:

```text
You may use these libraries for local deployment, by installing them in the
same directory as your application. We don't recommend local deployment because
it makes you responsible for delivering updates to your deployed applications.
```

---

### 1.4 Shipped Japanese Voice Model (`ja` - `css10-ja-6lang-fp16.onnx` and `config.json`)

- **Model repository and version:** https://huggingface.co/ayousanz/piper-plus-css10-ja-6lang (published release revision `bd0d812d4db9182ecdb907ef074becf9e230c17f`)
- **Shipped files (desktop ZIP archive and Microsoft Store package only; both unmodified, byte-for-byte identical to upstream):**
  - `voice/packs/ja/model/css10-ja-6lang-fp16.onnx` (`39,652,717` bytes, SHA-256 `5ebc51dbf897238523f3df0d6e0f6c93033bc5cda3f8602a8379ebe2a4738c42`)
  - `voice/packs/ja/model/config.json` (`5,912` bytes, SHA-256 `3c613dacf139349c20159433559b2e94e6364e9a340d95245f3de6006f453fcc`)
- **Fine-tuning voice dataset (`CSS10 Japanese`, v1.1, 6,841 utterances, 50 epochs):**
  - Source repository: https://github.com/Kyubyong/css10 (scripts under `Apache-2.0`, https://raw.githubusercontent.com/Kyubyong/css10/master/LICENSE)
  - Underlying voice recording: LibriVox public domain Japanese audiobook recording of *Meian* by Soseki Natsume, read by `ekzemplaro` (https://librivox.org/meian-by-soseki-natsume/).
- **Upstream pre-trained base model (`ayousanz/piper-plus-base`):**
  - Source repository: https://huggingface.co/ayousanz/piper-plus-base
  - Attribution and license of the published base weights: Creative Commons Attribution 4.0 International (`CC BY 4.0`, https://creativecommons.org/licenses/by/4.0/), published by `ayousanz`.
  - Upstream modification note: Speaker identity embeddings (`emb_g` of the 571 base speakers) were removed by the upstream author prior to single-speaker fine-tuning on `CSS10 Japanese`. Topogenia redistributes the published `css10-ja-6lang-fp16.onnx` and `config.json` files without modification.
  - **Published upstream pre-training corpora of `ayousanz/piper-plus-base` (informational provenance disclosure by the upstream model author; none of these audio datasets are shipped with Topogenia):**
    - `LibriTTS-R` (English, 74,912 utterances): `CC BY 4.0` (https://www.openslr.org/141/)
    - `AISHELL-3` (Chinese, 63,223 utterances): `Apache-2.0` (https://www.openslr.org/93/)
    - `CML-TTS` (Spanish, French, Portuguese, 309,904 utterances): `CC BY 4.0` (https://www.openslr.org/146/)
    - `MOE-Speech` (Japanese, 60,148 utterances, 11.8% of upstream base pre-training; https://huggingface.co/datasets/litagin/moe-speech): used upstream by `ayousanz` solely for machine-learning pre-training under Article 30-4 of the Copyright Act of Japan (statutory information-analysis exception, not under a third-party redistribution license attached to this notice; no audio, text, or base speaker identity embedding from `MOE-Speech` is distributed with Topogenia).

---

### 1.5 Shipped French Voice (`fr` - Pocket TTS French Model + Default Voice `estelle`)

The French voice is shipped with the desktop ZIP archive and the Microsoft Store package (and excluded from the Server package).

- **Model weights, tokenizer, and notice (`voice/packs/fr/`):**
  - Upstream repository and published version: `kyutai/pocket-tts-without-voice-cloning` (Pocket TTS `1.0` weights released for `pocket-tts` `v4.0.1`, Hugging Face revision `0fc18535ef60b43603130f82832a2b6dbbe6b04b`), https://huggingface.co/kyutai/pocket-tts-without-voice-cloning
  - Shipped files:
    - `voice/packs/fr/model/model.safetensors` (`219,029,196` bytes, SHA-256 `56366cfed6c25bfcd3bf4c61e66e06efaf52e78a5d06e1dcade1c588495bc699`, `languages/french/model.safetensors`, unmodified)
    - `voice/packs/fr/model/tokenizer.json` (`246,403` bytes, SHA-256 `6211acffe9cb95172f71f0051f18e26ea305b2b32ea00b331ee976551c70887f`, `languages/french/tokenizer.json`, unmodified)
    - `voice/packs/fr/NOTICE.txt` (`2,958` bytes, SHA-256 `e3475849d8af1a5ede8cf687457c7cb62b67090b9d8eed80e9bd779977e49951`, pack attribution notice)
  - Status: **Unmodified** (exact SHA-256 match with upstream; see Part 3).
  - Attribution: *Pocket TTS by Kyutai*
  - License: Creative Commons Attribution 4.0 International (`CC BY 4.0`, https://creativecommons.org/licenses/by/4.0/)
  - Publisher lawful-use notice (`Prohibited use`, https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/raw/main/README.md): No unlawful use, deceptive impersonation, non-consensual voice cloning, or harmful content.
  - Training data disclosure: Detailed per-corpus breakdown for the French weights is not separately published by Kyutai.
- **Voice embedding (`voice/packs/fr/voices/estelle.safetensors`):**
  - Source and version: `kyutai/pocket-tts-without-voice-cloning` (Pocket TTS `1.0`, revision `0fc18535ef60b43603130f82832a2b6dbbe6b04b`, `languages/french/embeddings/estelle.safetensors`, `7,571,256` bytes, SHA-256 `d9efd55657f74ba9483caec23f9fd1d155e121b058feef86af3760d54ea8aa15`), precomputed upstream by Kyutai from `kyutai/tts-voices` (`unmute-prod-website/developpeuse-3.wav`, https://huggingface.co/kyutai/tts-voices).
  - Status: **Unmodified** (exact SHA-256 match with upstream; see Part 3).
  - License: CC0 1.0 Universal (Public Domain Dedication), https://creativecommons.org/publicdomain/zero/1.0/
  - Courtesy attribution: Recorded and released by Kyutai.

---

### 1.6 Shipped English Voice (`en` - Pocket TTS English Model + Default Voice `alba`)

The English voice is shipped with the desktop ZIP archive and the Microsoft Store package (and excluded from the Server package).

- **Model weights, tokenizer, and notice (`voice/packs/en/`):**
  - Upstream repository and published version: `kyutai/pocket-tts-without-voice-cloning` (Pocket TTS `1.0` weights released for `pocket-tts` `v4.0.1`, Hugging Face revision `0fc18535ef60b43603130f82832a2b6dbbe6b04b`), https://huggingface.co/kyutai/pocket-tts-without-voice-cloning
  - Shipped files:
    - `voice/packs/en/model/model.safetensors` (`219,029,196` bytes, SHA-256 `4c56cbd171c63e8a26ea61f5d48b8a0cd8f3c51f4652c0ab9a19bfcced8c931d`, `languages/english/model.safetensors`, unmodified)
    - `voice/packs/en/model/tokenizer.json` (`245,020` bytes, SHA-256 `f498428e1eafee50492f7be13dc9bfafcfc12e508cd0eb1b01c92ecd5d8c6687`, `languages/english/tokenizer.json`, unmodified)
    - `voice/packs/en/NOTICE.txt` (`3,099` bytes, SHA-256 `c6fb42f2ba6e1be450ea34992b5cfd6836cd7258195550863a40cbb984399a2a`, pack attribution notice)
  - Status: **Unmodified** (exact SHA-256 match with upstream; see Part 3).
  - Attribution: *Pocket TTS by Kyutai*
  - License: Creative Commons Attribution 4.0 International (`CC BY 4.0`, https://creativecommons.org/licenses/by/4.0/)
  - Publisher lawful-use notice: Same `Prohibited use` terms as Section 1.5 above.
  - Training data disclosure: Kyutai Pocket TTS technical post (https://kyutai.org/blog/2026-01-13-pocket-tts) and CALM paper (Appendix D lists English corpora including `LibriLight`, `LibriTTS-R`, `MLS`, `VCTK`, `Expresso`, `EARS`, `Emilia-YODAS`, and `HiFi-TTS-2`).
- **Voice embedding (`voice/packs/en/voices/alba.safetensors`):**
  - Source and version: `kyutai/pocket-tts-without-voice-cloning` (Pocket TTS `1.0`, revision `0fc18535ef60b43603130f82832a2b6dbbe6b04b`, `languages/english/embeddings/alba.safetensors`, `6,244,152` bytes, SHA-256 `5850f417028fb2bf6de31e5e395e56ee7a21ac0e52ef31aebd4a6a2847d72e9c`), precomputed upstream by Kyutai from `kyutai/tts-voices` (`alba-mackenna/casual.wav`, https://huggingface.co/kyutai/tts-voices).
  - Status: **Unmodified** (exact SHA-256 match with upstream; see Part 3).
  - Attribution: Voice acted by Alba MacKenna, distributed by Kyutai.
  - License: Creative Commons Attribution 4.0 International (`CC BY 4.0`, https://creativecommons.org/licenses/by/4.0/)

---

### 1.7 VOICEVOX Library (`voicevox_core.dll` v0.17.1 and `voicevox_onnxruntime.dll` v1.23.2 CPU-only, `voice/voicevox/`)

These two libraries are shipped unmodified in `voice/voicevox/` of the desktop ZIP archive and the Microsoft Store package (and excluded from the Server package). The product loads them only when the user has deposited the optional VOICEVOX Nemo data pack (Part 2) and chosen one of its voices for a video; they read no other voice.

#### 1.7.1 `voicevox_core` (`voicevox_core.dll`, v0.17.1)

- **Upstream release:** https://github.com/VOICEVOX/voicevox_core/releases/tag/0.17.1 (`voicevox_core-windows-x64-0.17.1.zip`)
- **Binary SHA-256:** `ec9e730ae9e1ae897aecf78bf380b9d9c34120f8b4be2d3844f52c9efde5bc91` (`5,950,408` bytes, unmodified official Windows x64 binary)
- **Copyright holder:** Hiroshiba Kazuyuki (2021)
- **License:** MIT License
- **Primary source:** https://raw.githubusercontent.com/VOICEVOX/voicevox_core/0.17.1/LICENSE

```text
Copyright (c) 2021 Hiroshiba Kazuyuki

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

#### 1.7.2 `VOICEVOX/open_jtalk-rs` (v0.1.25 / `open_jtalk-sys` v0.16.111, statically linked in `voicevox_core.dll`)

- **Upstream repository:** https://github.com/VOICEVOX/open_jtalk-rs
- **Copyright holder:** qwerty2501 (2022)
- **License:** BSD 3-Clause License
- **Primary source:** https://raw.githubusercontent.com/VOICEVOX/open_jtalk-rs/main/LICENCE
- **Note:** `voicevox_core.dll` also statically links Open JTalk (`v1.11`) and MeCab (`v0.996`) (whose full BSD-3-Clause notices are already reproduced in Sections 1.1.6 and 1.1.7 above for the shipped Japanese engine) and links no MPL-2.0 crate: the 6 MPL-2.0 crates of the `Cargo.lock` of the `voicevox_core@0.17.1` workspace (`cbindgen` 0.28.0, `colored` 2.2.0, `cssparser` 0.36.0, `cssparser-macros` 0.6.1, `dtoa-short` 0.3.5, `selectors` 0.33.0) serve only the build tool `xtask`, the benchmarks, or the standalone `downloader` binary, and none of them is compiled into `voicevox_core.dll`. All other crates in `voicevox_core@0.17.1` (`Cargo.lock`, 601 packages total, including `r-efi` under `MIT` / `Apache-2.0`) are permissively licensed, with zero exclusive GPL, AGPL, or LGPL crates; the copyright notices and license texts of the crates linked in `voicevox_core.dll` are in `licenses/voice-rust-crates-notices.txt`.

```text
BSD 3-Clause License

Copyright (c) 2022, qwerty2501
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

#### 1.7.3 `VOICEVOX ONNX Runtime` (`voicevox_onnxruntime.dll`, v1.23.2 CPU build)

- **Upstream release:** https://github.com/VOICEVOX/onnxruntime-builder/releases/tag/voicevox_onnxruntime-1.23.2 (`voicevox_onnxruntime-win-x64-1.23.2.tgz`)
- **Binary SHA-256:** `53bc7f528ec804fe4e80a57ed03bcecb580b1ed6f8eae4b08613487e9135453e` (`14,479,304` bytes, unmodified CPU-only DLL)
- **Companion notice file in the upstream archive:** `third-party-notices.html` (`408,143` bytes, SHA-256 `3f39ada62bb67966c1fc3ca4acfef20154497c4ec3f5c034ea4579264c8265ed`, unmodified Microsoft ONNX Runtime third-party notices), shipped unmodified beside this file as `licenses/voicevox_onnxruntime-third-party-notices.html`.
- **Applicable terms:**
  1. `VOICEVOX ONNX Runtime 利用規約` (`TERMS.txt` included in the official archive; clause 2 expressly authorizes commercial and non-commercial redistribution embedded in an application; clauses 3 and 4 require compliance with voice library terms and passing this notice downstream);
  2. `VOICEVOX/onnxruntime-builder` build scripts (`MIT`, Copyright 2021 VOICEVOX);
  3. Microsoft ONNX Runtime (`v1.23.2`, `MIT`, Copyright Microsoft Corporation, full text in Section 1.1.3 above).

Verbatim `TERMS.txt` of `voicevox_onnxruntime`:

```text
# VOICEVOX ONNX Runtime 利用規約

## 許諾内容

1. 商用・非商用問わず利用することができます
2. アプリケーションに組み込んで再配布することができます
3. 作成された音声を利用する際は、各音声ライブラリの規約に従ってください
4. 作成された音声の利用を他者に許諾する際は、当該他者に対し本許諾内容の 3 及び 4 の遵守を義務付けてください

## 禁止事項

- 逆コンパイル・リバースエンジニアリング及びこれらの方法の公開すること
- 製作者または第三者に不利益をもたらす行為
- 公序良俗に反する行為

## 免責事項

本ソフトウェアにより生じた損害・不利益について、製作者は一切の責任を負いません。

## その他

ご利用の際は VOICEVOX を利用したことがわかるクレジット表記が必要です。
```

English summary of `VOICEVOX ONNX Runtime` Terms (`TERMS.txt`):
- Permitted: (1) Commercial and non-commercial use; (2) Embedding in an application and redistributing it; (3) Generated audio must follow the applicable voice library terms; (4) When permitting third parties to use generated audio, they must be obligated to comply with items (3) and (4).
- Prohibited: Decompilation, reverse engineering, or publishing methods thereof; acts harming the author or third parties; acts contrary to public order and morals.
- Disclaimer: Provided without warranty; the author accepts no liability for any damage or disadvantage.
- Credit: When used, credit indicating that VOICEVOX was used is required (for VOICEVOX Nemo: `VOICEVOX Nemo`).

Verbatim `LICENSE` of `VOICEVOX/onnxruntime-builder` (https://raw.githubusercontent.com/VOICEVOX/onnxruntime-builder/main/LICENSE):

```text
MIT License

Copyright (c) 2021 VOICEVOX

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## PART 2 - OPTIONAL USER-DEPOSITED VOICEVOX NEMO JAPANESE VIDEO-EXPORT PACK (NOT SHIPPED)

The VOICEVOX Nemo Japanese video-export data pack is **not** shipped in any Topogenia package: the user deposits the corresponding data-only pack locally, and the VOICEVOX library shipped in the desktop packages (Section 1.7) reads it. The product downloads nothing. This Part is informative: it gives the terms that apply to the user who deposits the pack.

### 2.1 VOICEVOX Nemo Japanese Video-Export Data Pack (`n0.vvm` + `open_jtalk_dic_utf_8-1.11`, Not Shipped)

These data files are not shipped with Topogenia. They apply only when a user deposits the VOICEVOX Nemo data-only pack.

#### 2.1.1 VOICEVOX Nemo Voice Model (`n0.vvm`, v0.17.1)

- **Upstream release:** https://github.com/VOICEVOX/voicevox_vvm/releases/tag/0.17.1 (`n0.vvm`)
- **File SHA-256:** `f9793559a0ecad1622c15e68674860d7d00ce2736cf02b3f46b083e989c74ec7` (`75,175,864` bytes, unmodified official model file)
- **Terms of use:** Whoever uses the voices must comply with the terms below from the first use, including the prohibition of any use for machine learning. Commercial and non-commercial use is permitted when credited.
- **Mandatory credit string:** **`VOICEVOX Nemo`**. Topogenia inserts an automatic end-card credit in exported videos using VOICEVOX Nemo. If a user trims the end-card or reuses the audio alone, the user must retain the `VOICEVOX Nemo` credit.
- **Primary sources:**
  - Model terms: https://raw.githubusercontent.com/VOICEVOX/voicevox_vvm/0.17.1/TERMS.txt
  - VOICEVOX Nemo library terms: https://voicevox.hiroshiba.jp/nemo/term/
  - Credit FAQ: https://voicevox.hiroshiba.jp/qa/

Verbatim excerpts of `TERMS.txt` of `VOICEVOX/voicevox_vvm@0.17.1`: the whole `VOICEVOX 音声モデル 利用規約`, then the heading of its voice library terms and their `## VOICEVOX Nemo` section (the sections of the other voice libraries, whose voices `n0.vvm` does not hold, are left out):

```text
# VOICEVOX 音声モデル 利用規約

## 許諾内容

1. 商用・非商用問わず利用することができます
2. アプリケーションに組み込んで再配布することができます
3. 作成された音声を利用する際は、各音声ライブラリの規約に従ってください
4. 作成された音声の利用を他者に許諾する際は、当該他者に対し本許諾内容の 3 及び 4 の遵守を義務付けてください

## 禁止事項

- 逆コンパイル・リバースエンジニアリング及びこれらの方法の公開すること
- 製作者または第三者に不利益をもたらす行為
- 公序良俗に反する行為

## 免責事項

本ソフトウェアにより生じた損害・不利益について、製作者は一切の責任を負いません。

## その他

ご利用の際は VOICEVOX を利用したことがわかるクレジット表記が必要です。

---

# 音声ライブラリ利用規約

## VOICEVOX Nemo

VOICEVOX Nemo の音声ライブラリを用いて生成した音声は、
「VOICEVOX Nemo」とクレジットを記載すれば、商用・非商用で利用可能です。

利用規約の詳細は以下をご確認ください。
https://voicevox.hiroshiba.jp/nemo/term/
```

Verbatim `VOICEVOX Nemo 利用規約` (https://voicevox.hiroshiba.jp/nemo/term/):

```text
VOICEVOX Nemo 利用規約

利用許諾
VOICEVOX Nemo を用いて制作された音声は、クレジットを表記すれば商用・非商用問わずご利用いただけます。

禁止事項
・クレジット表記無しでの利用
・公序良俗に著しく反する内容での利用
・VOICEVOX や音声提供者の有する信用、品質、品位、イメージを著しく損なうような利用
・VOICEVOX、音声提供者、及び第三者の権利を侵害する内容での利用
・著作情報を偽っての利用
・犯罪の助長を目的とした利用
・機械学習での利用
・本規約に違反しての利用
それ以外にも不適当と判断した場合には、音声の公開を中止するよう要請する場合があります。

保証の否認及び免責
VOICEVOX Nemo を用いて制作された音声は、利用者の特定の目的に適合すること、期待する機能・正確性・有用性を有すること、及び不具合が生じないことについて、何ら保証するものではありません。当グループは、音声を利用したことに起因する直接的又は間接的な損害に関して、一切責任を負わないものとします。当グループは、音声に関連して利用者と第三者との間において生じた取引、連絡、紛争等については、一切責任を負わないものとします。

規約の変更
本規約を変更した規約は VOICEVOX が Web サイト等で告知を行い、利用者が音声の利用を続行またはダウンロードを行った時点で有効になるものとします。規約変更以前に発表された作品の内、規約を変更することで規約違反になる作品については原則として不遡及となります。ただし、あまりにも悪質なものの場合は公開を中止するように要請する場合があります。

準拠法
本規約は、日本法に準拠し、日本法に従って解釈されるものとします。本規約に強行法規に抵触する規定がある場合、抵触部分のみ無効となり、抵触部分は強行法規の範囲内で最も近い内容に修正されるものとします。

管轄
本規約に関する一切の紛争は、東京簡易裁判所または東京地方裁判所を第 1 審の専属的合意管轄裁判所とします。
```

English summary of `VOICEVOX Nemo` Terms of Use (for non-Japanese readers; the Japanese original above is authoritative):
- **Permission:** Audio generated with VOICEVOX Nemo may be used commercially and non-commercially provided that credit (`VOICEVOX Nemo`) is displayed.
- **Prohibited uses:** Using without credit; content severely violating public order and morals; uses severely harming the reputation, quality, dignity, or image of VOICEVOX or voice providers; infringing rights of VOICEVOX, voice providers, or third parties; falsifying authorship/copyright information; promoting criminal acts; **use for machine learning (`機械学習での利用`)**; or any other violation of these terms.
- **Disclaimer:** No warranty of fitness, accuracy, or absence of defects; no liability for direct or indirect damages or third-party disputes.
- **Governing law and jurisdiction:** Laws of Japan; exclusive first-instance jurisdiction of the Tokyo Summary Court or Tokyo District Court.
- **Downstream obligation (Clause 4 of `TERMS.txt`):** Any user who distributes or authorizes third parties to use audio generated by VOICEVOX Nemo must require compliance with these VOICEVOX Nemo terms.

#### 2.1.2 Open JTalk UTF-8 Dictionary (`open_jtalk_dic_utf_8-1.11`, v1.11, 9 files)

- **Upstream source:** Open JTalk official UTF-8 dictionary archive `open_jtalk_dic_utf_8-1.11.tar.gz` (`open_jtalk_dic_utf_8-1.11`, version `1.11`, `107,304,813` bytes total across 9 unmodified files, including `COPYING` SHA-256 `f4eca42ebd930e2c6e57fca58319d989bebcd1510cb7714b149c50f5425135ea`).
- **License:** BSD 3-Clause License (NAIST-JDIC, The UniDic Consortium, and Open JTalk / Nagoya Institute of Technology).

Verbatim `open_jtalk_dic_utf_8-1.11/COPYING` (all three BSD 3-Clause notices):

```text
Copyright (c) 2009, Nara Institute of Science and Technology, Japan.

All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

Redistributions of source code must retain the above copyright notice,
this list of conditions and the following disclaimer.
Redistributions in binary form must reproduce the above copyright
notice, this list of conditions and the following disclaimer in the
documentation and/or other materials provided with the distribution.
Neither the name of the Nara Institute of Science and Technology
(NAIST) nor the names of its contributors may be used to endorse or
promote products derived from this software without specific prior
written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR
CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

Copyright (c) 2011-2017, The UniDic Consortium
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

 * Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.

 * Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the
   distribution.

 * Neither the name of the UniDic Consortium nor the names of its
   contributors may be used to endorse or promote products derived
   from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

/* ----------------------------------------------------------------- */
/*           The Japanese TTS System "Open JTalk"                    */
/*           developed by HTS Working Group                          */
/*           http://open-jtalk.sourceforge.net/                      */
/* ----------------------------------------------------------------- */
/*                                                                   */
/*  Copyright (c) 2008-2016  Nagoya Institute of Technology          */
/*                           Department of Computer Science          */
/*                                                                   */
/* All rights reserved.                                              */
/*                                                                   */
/* Redistribution and use in source and binary forms, with or        */
/* without modification, are permitted provided that the following   */
/* conditions are met:                                               */
/*                                                                   */
/* - Redistributions of source code must retain the above copyright  */
/*   notice, this list of conditions and the following disclaimer.   */
/* - Redistributions in binary form must reproduce the above         */
/*   copyright notice, this list of conditions and the following     */
/*   disclaimer in the documentation and/or other materials provided */
/*   with the distribution.                                          */
/* - Neither the name of the HTS working group nor the names of its  */
/*   contributors may be used to endorse or promote products derived */
/*   from this software without specific prior written permission.   */
/*                                                                   */
/* THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND            */
/* CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,       */
/* INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF          */
/* MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE          */
/* DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS */
/* BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,          */
/* EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED   */
/* TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,     */
/* DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON */
/* ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,   */
/* OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY    */
/* OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE           */
/* POSSIBILITY OF SUCH DAMAGE.                                       */
/* ----------------------------------------------------------------- */
```

---

## PART 3 - CC BY 4.0 / CC0 1.0 MODIFICATION STATUS AND ATTRIBUTION MATRIX

Under Creative Commons Attribution 4.0 International (`CC BY 4.0`, Section 3(a)(1)(C), https://creativecommons.org/licenses/by/4.0/legalcode), distributors must indicate whether the licensed material was modified. Every model and voice file below is shipped in the desktop ZIP archive and the Microsoft Store package (never in the Server package) and has been cryptographically verified by SHA-256 against its upstream Hugging Face release file:

| Shipped File (`voice/packs/`) | Delivery Scope | Upstream Repository, Version & Path | License | Modified by Topogenia? | Verified SHA-256 |
|---|---|---|---|---|---|
| `ja/model/css10-ja-6lang-fp16.onnx` | Shipped (`ja`) | `ayousanz/piper-plus-css10-ja-6lang` (`rev bd0d812d`) :: `css10-ja-6lang-fp16.onnx` | `CC BY 4.0` (base `piper-plus-base`) + Public Domain (`CSS10` voice) | **No (unmodified)** (note: upstream author removed base speaker embeddings `emb_g` and fine-tuned on CSS10 Japanese) | `5ebc51dbf897238523f3df0d6e0f6c93033bc5cda3f8602a8379ebe2a4738c42` |
| `ja/model/config.json` | Shipped (`ja`) | `ayousanz/piper-plus-css10-ja-6lang` (`rev bd0d812d`) :: `config.json` | Same as model above | **No (unmodified)** | `3c613dacf139349c20159433559b2e94e6364e9a340d95245f3de6006f453fcc` |
| `fr/model/model.safetensors` | Shipped (`fr`) | `kyutai/pocket-tts-without-voice-cloning` (`v1.0`, `rev 0fc18535`) :: `languages/french/model.safetensors` | `CC BY 4.0` (*Pocket TTS by Kyutai*) | **No (unmodified)** | `56366cfed6c25bfcd3bf4c61e66e06efaf52e78a5d06e1dcade1c588495bc699` |
| `fr/model/tokenizer.json` | Shipped (`fr`) | `kyutai/pocket-tts-without-voice-cloning` (`v1.0`, `rev 0fc18535`) :: `languages/french/tokenizer.json` | `CC BY 4.0` (*Pocket TTS by Kyutai*) | **No (unmodified)** | `6211acffe9cb95172f71f0051f18e26ea305b2b32ea00b331ee976551c70887f` |
| `fr/voices/estelle.safetensors` | Shipped (`fr`) | `kyutai/pocket-tts-without-voice-cloning` (`v1.0`, `rev 0fc18535`) :: `languages/french/embeddings/estelle.safetensors` | `CC0 1.0` (from `kyutai/tts-voices/unmute-prod-website/developpeuse-3.wav`) | **No (unmodified)** | `d9efd55657f74ba9483caec23f9fd1d155e121b058feef86af3760d54ea8aa15` |
| `en/model/model.safetensors` | Shipped (`en`) | `kyutai/pocket-tts-without-voice-cloning` (`v1.0`, `rev 0fc18535`) :: `languages/english/model.safetensors` | `CC BY 4.0` (*Pocket TTS by Kyutai*) | **No (unmodified)** | `4c56cbd171c63e8a26ea61f5d48b8a0cd8f3c51f4652c0ab9a19bfcced8c931d` |
| `en/model/tokenizer.json` | Shipped (`en`) | `kyutai/pocket-tts-without-voice-cloning` (`v1.0`, `rev 0fc18535`) :: `languages/english/tokenizer.json` | `CC BY 4.0` (*Pocket TTS by Kyutai*) | **No (unmodified)** | `f498428e1eafee50492f7be13dc9bfafcfc12e508cd0eb1b01c92ecd5d8c6687` |
| `en/voices/alba.safetensors` | Shipped (`en`) | `kyutai/pocket-tts-without-voice-cloning` (`v1.0`, `rev 0fc18535`) :: `languages/english/embeddings/alba.safetensors` | `CC BY 4.0` (Alba MacKenna / Kyutai, from `kyutai/tts-voices/alba-mackenna/casual.wav`) | **No (unmodified)** | `5850f417028fb2bf6de31e5e395e56ee7a21ac0e52ef31aebd4a6a2847d72e9c` |

- **CC BY 4.0 Legal Code:** https://creativecommons.org/licenses/by/4.0/legalcode (Human-readable summary: https://creativecommons.org/licenses/by/4.0/). Topogenia applies no additional legal terms or technological measures that restrict recipients from exercising the permissions granted by CC BY 4.0 on these files.
- **CC0 1.0 Legal Code:** https://creativecommons.org/publicdomain/zero/1.0/legalcode (Human-readable summary: https://creativecommons.org/publicdomain/zero/1.0/).

---

## PART 4 - MOZILLA PUBLIC LICENSE VERSION 2.0 (MPL-2.0)

### 4.1 Covered MPL-2.0 Components by Binary

All MPL-2.0 Rust crates listed below are statically linked **unmodified** inside their respective upstream pre-built binaries. `voicevox_core.dll` (Section 1.7) links none:

1. **In `pocket-tts.exe` (`kyutai-labs/pocket-tts@v4.0.1`, shipped in Desktop ZIP and Microsoft Store packages; 18 crates):**
   - `symphonia` (`0.5.5`), `symphonia-bundle-flac` (`0.5.5`), `symphonia-bundle-mp3` (`0.5.5`), `symphonia-codec-aac` (`0.5.5`), `symphonia-codec-adpcm` (`0.5.5`), `symphonia-codec-alac` (`0.5.5`), `symphonia-codec-pcm` (`0.5.5`), `symphonia-codec-vorbis` (`0.5.5`), `symphonia-core` (`0.5.5`), `symphonia-format-caf` (`0.5.5`), `symphonia-format-isomp4` (`0.5.5`), `symphonia-format-mkv` (`0.5.5`), `symphonia-format-ogg` (`0.5.5`), `symphonia-format-riff` (`0.5.5`), `symphonia-metadata` (`0.5.5`), `symphonia-utils-xiph` (`0.5.5`) - Source: https://github.com/pdeljanov/Symphonia (tag `v0.5.5`, crates.io packages `0.5.5`)
   - `colored` (`3.1.1`) - Source: https://github.com/mackwic/colored (tag `v3.1.1`)
   - `option-ext` (`0.2.0`) - Source: https://github.com/soc/option-ext (tag `v0.2.0`)

   Copyright notices of these crates, as their official `.crate` sources state them:
   - `symphonia` and every `symphonia-*` crate (`0.5.5`): Copyright (c) 2019-2022 The Project Symphonia Developers
   - `colored` (`3.1.1`): Copyright (c) 2016-2025 Thomas Wickham (mackwic) and colored contributors
   - `option-ext` (`0.2.0`): Copyright (c) Simon Ochsenreither
2. **In `piper-plus-cli.exe` (`ayutaz/piper-plus@v2.1.0`, shipped in Desktop ZIP and Microsoft Store packages; 4 crates):**
   - `symphonia` (`0.5.5`), `symphonia-bundle-mp3` (`0.5.5`), `symphonia-core` (`0.5.5`), `symphonia-metadata` (`0.5.5`) - Source: https://github.com/pdeljanov/Symphonia (tag `v0.5.5`, crates.io packages `0.5.5`); Copyright (c) 2019-2022 The Project Symphonia Developers

### 4.2 What MPL-2.0 Requires for Source Code Access

- **Section 3.2(a) (Distribution of Executable Form):** When Covered Software is distributed in Executable Form, the corresponding Source Code Form must be made available under MPL-2.0, and the distributor must inform recipients how they can obtain a copy of that Source Code Form by reasonable means in a timely manner, at no more than the cost of distribution. Because all MPL-2.0 crates above are shipped unmodified from the official upstream releases, their exact Source Code Form is publicly available from `crates.io` (`https://static.crates.io/crates/<crate>/<crate>-<version>.crate`) and at the upstream repositories listed in Section 4.1 (pinned by SHA-256 checksum in each engine's `Cargo.lock` at the release tags cited in Parts 1.1 and 1.2). In addition, so that source availability remains guaranteed independently of third-party hosting, the unmodified `.crate` source archives of all 18 shipped MPL-2.0 crates are published free of charge with each Topogenia release, as the archive `mpl-2.0-sources.zip`, on the releases page of the product: https://topogenia.com/en/versions/
- **Section 3.2(b) (Different License for Executable Form):** The Executable Form may be distributed under MPL-2.0 or under different terms (such as Topogenia's product license), provided those terms do not attempt to limit or alter the recipient's rights in the Source Code Form under MPL-2.0.
- **Section 3.3 (Distribution of a Larger Work):** Combining MPL-2.0 Covered Software with other code not governed by MPL-2.0 to create a Larger Work is expressly permitted; MPL-2.0 does not extend to the other files of the Larger Work, provided the source-availability and notice obligations of MPL-2.0 are fulfilled for the Covered Software.

### 4.3 Full Text of the Mozilla Public License Version 2.0

Primary source: https://www.mozilla.org/media/MPL/2.0/index.815ca599c9df.txt

```text
Mozilla Public License Version 2.0
==================================

1. Definitions
--------------

1.1. "Contributor"
    means each individual or legal entity that creates, contributes to
    the creation of, or owns Covered Software.

1.2. "Contributor Version"
    means the combination of the Contributions of others (if any) used
    by a Contributor and that particular Contributor's Contribution.

1.3. "Contribution"
    means Covered Software of a particular Contributor.

1.4. "Covered Software"
    means Source Code Form to which the initial Contributor has attached
    the notice in Exhibit A, the Executable Form of such Source Code
    Form, and Modifications of such Source Code Form, in each case
    including portions thereof.

1.5. "Incompatible With Secondary Licenses"
    means

    (a) that the initial Contributor has attached the notice described
        in Exhibit B to the Covered Software; or

    (b) that the Covered Software was made available under the terms of
        version 1.1 or earlier of the License, but not also under the
        terms of a Secondary License.

1.6. "Executable Form"
    means any form of the work other than Source Code Form.

1.7. "Larger Work"
    means a work that combines Covered Software with other material, in
    a separate file or files, that is not Covered Software.

1.8. "License"
    means this document.

1.9. "Licensable"
    means having the right to grant, to the maximum extent possible,
    whether at the time of the initial grant or subsequently, any and
    all of the rights conveyed by this License.

1.10. "Modifications"
    means any of the following:

    (a) any file in Source Code Form that results from an addition to,
        deletion from, or modification of the contents of Covered
        Software; or

    (b) any new file in Source Code Form that contains any Covered
        Software.

1.11. "Patent Claims" of a Contributor
    means any patent claim(s), including without limitation, method,
    process, and apparatus claims, in any patent Licensable by such
    Contributor that would be infringed, but for the grant of the
    License, by the making, using, selling, offering for sale, having
    made, import, or transfer of either its Contributions or its
    Contributor Version.

1.12. "Secondary License"
    means either the GNU General Public License, Version 2.0, the GNU
    Lesser General Public License, Version 2.1, the GNU Affero General
    Public License, Version 3.0, or any later versions of those
    licenses.

1.13. "Source Code Form"
    means the form of the work preferred for making modifications.

1.14. "You" (or "Your")
    means an individual or a legal entity exercising rights under this
    License. For legal entities, "You" includes any entity that
    controls, is controlled by, or is under common control with You. For
    purposes of this definition, "control" means (a) the power, direct
    or indirect, to cause the direction or management of such entity,
    whether by contract or otherwise, or (b) ownership of more than
    fifty percent (50%) of the outstanding shares or beneficial
    ownership of such entity.

2. License Grants and Conditions
--------------------------------

2.1. Grants

Each Contributor hereby grants You a world-wide, royalty-free,
non-exclusive license:

(a) under intellectual property rights (other than patent or trademark)
    Licensable by such Contributor to use, reproduce, make available,
    modify, display, perform, distribute, and otherwise exploit its
    Contributions, either on an unmodified basis, with Modifications, or
    as part of a Larger Work; and

(b) under Patent Claims of such Contributor to make, use, sell, offer
    for sale, have made, import, and otherwise transfer either its
    Contributions or its Contributor Version.

2.2. Effective Date

The licenses granted in Section 2.1 with respect to any Contribution
become effective for each Contribution on the date the Contributor first
distributes such Contribution.

2.3. Limitations on Grant Scope

The licenses granted in this Section 2 are the only rights granted under
this License. No additional rights or licenses will be implied from the
distribution or licensing of Covered Software under this License.
Notwithstanding Section 2.1(b) above, no patent license is granted by a
Contributor:

(a) for any code that a Contributor has removed from Covered Software;
    or

(b) for infringements caused by: (i) Your and any other third party's
    modifications of Covered Software, or (ii) the combination of its
    Contributions with other software (except as part of its Contributor
    Version); or

(c) under Patent Claims infringed by Covered Software in the absence of
    its Contributions.

This License does not grant any rights in the trademarks, service marks,
or logos of any Contributor (except as may be necessary to comply with
the notice requirements in Section 3.4).

2.4. Subsequent Licenses

No Contributor makes additional grants as a result of Your choice to
distribute the Covered Software under a subsequent version of this
License (see Section 10.2) or under the terms of a Secondary License (if
permitted under the terms of Section 3.3).

2.5. Representation

Each Contributor represents that the Contributor believes its
Contributions are its original creation(s) or it has sufficient rights
to grant the rights to its Contributions conveyed by this License.

2.6. Fair Use

This License is not intended to limit any rights You have under
applicable copyright doctrines of fair use, fair dealing, or other
equivalents.

2.7. Conditions

Sections 3.1, 3.2, 3.3, and 3.4 are conditions of the licenses granted
in Section 2.1.

3. Responsibilities
-------------------

3.1. Distribution of Source Form

All distribution of Covered Software in Source Code Form, including any
Modifications that You create or to which You contribute, must be under
the terms of this License. You must inform recipients that the Source
Code Form of the Covered Software is governed by the terms of this
License, and how they can obtain a copy of this License. You may not
attempt to alter or restrict the recipients' rights in the Source Code
Form.

3.2. Distribution of Executable Form

If You distribute Covered Software in Executable Form then:

(a) such Covered Software must also be made available in Source Code
    Form, as described in Section 3.1, and You must inform recipients of
    the Executable Form how they can obtain a copy of such Source Code
    Form by reasonable means in a timely manner, at a charge no more
    than the cost of distribution to the recipient; and

(b) You may distribute such Executable Form under the terms of this
    License, or sublicense it under different terms, provided that the
    license for the Executable Form does not attempt to limit or alter
    the recipients' rights in the Source Code Form under this License.

3.3. Distribution of a Larger Work

You may create and distribute a Larger Work under terms of Your choice,
provided that You also comply with the requirements of this License for
the Covered Software. If the Larger Work is a combination of Covered
Software with a work governed by one or more Secondary Licenses, and the
Covered Software is not Incompatible With Secondary Licenses, this
License permits You to additionally distribute such Covered Software
under the terms of such Secondary License(s), so that the recipient of
the Larger Work may, at their option, further distribute the Covered
Software under the terms of either this License or such Secondary
License(s).

3.4. Notices

You may not remove or alter the substance of any license notices
(including copyright notices, patent notices, disclaimers of warranty,
or limitations of liability) contained within the Source Code Form of
the Covered Software, except that You may alter any license notices to
the extent required to remedy known factual inaccuracies.

3.5. Application of Additional Terms

You may choose to offer, and to charge a fee for, warranty, support,
indemnity or liability obligations to one or more recipients of Covered
Software. However, You may do so only on Your own behalf, and not on
behalf of any Contributor. You must make it absolutely clear that any
such warranty, support, indemnity, or liability obligation is offered by
You alone, and You hereby agree to indemnify every Contributor for any
liability incurred by such Contributor as a result of warranty, support,
indemnity or liability terms You offer. You may include additional
disclaimers of warranty and limitations of liability specific to any
jurisdiction.

4. Inability to Comply Due to Statute or Regulation
---------------------------------------------------

If it is impossible for You to comply with any of the terms of this
License with respect to some or all of the Covered Software due to
statute, judicial order, or regulation then You must: (a) comply with
the terms of this License to the maximum extent possible; and (b)
describe the limitations and the code they affect. Such description must
be placed in a text file included with all distributions of the Covered
Software under this License. Except to the extent prohibited by statute
or regulation, such description must be sufficiently detailed for a
recipient of ordinary skill to be able to understand it.

5. Termination
--------------

5.1. The rights granted under this License will terminate automatically
if You fail to comply with any of its terms. However, if You become
compliant, then the rights granted under this License from a particular
Contributor are reinstated (a) provisionally, unless and until such
Contributor explicitly and finally terminates Your grants, and (b) on an
ongoing basis, if such Contributor fails to notify You of the
non-compliance by some reasonable means prior to 60 days after You have
come back into compliance. Moreover, Your grants from a particular
Contributor are reinstated on an ongoing basis if such Contributor
notifies You of the non-compliance by some reasonable means, this is the
first time You have received notice of non-compliance with this License
from such Contributor, and You become compliant prior to 30 days after
Your receipt of the notice.

5.2. If You initiate litigation against any entity by asserting a patent
infringement claim (excluding declaratory judgment actions,
counter-claims, and cross-claims) alleging that a Contributor Version
directly or indirectly infringes any patent, then the rights granted to
You by any and all Contributors for the Covered Software under Section
2.1 of this License shall terminate.

5.3. In the event of termination under Sections 5.1 or 5.2 above, all
end user license agreements (excluding distributors and resellers) which
have been validly granted by You or Your distributors under this License
prior to termination shall survive termination.

************************************************************************
*                                                                      *
*  6. Disclaimer of Warranty                                           *
*  -------------------------                                           *
*                                                                      *
*  Covered Software is provided under this License on an "as is"       *
*  basis, without warranty of any kind, either expressed, implied, or  *
*  statutory, including, without limitation, warranties that the       *
*  Covered Software is free of defects, merchantable, fit for a        *
*  particular purpose or non-infringing. The entire risk as to the     *
*  quality and performance of the Covered Software is with You.        *
*  Should any Covered Software prove defective in any respect, You     *
*  (not any Contributor) assume the cost of any necessary servicing,   *
*  repair, or correction. This disclaimer of warranty constitutes an   *
*  essential part of this License. No use of any Covered Software is   *
*  authorized under this License except under this disclaimer.         *
*                                                                      *
************************************************************************

************************************************************************
*                                                                      *
*  7. Limitation of Liability                                          *
*  --------------------------                                          *
*                                                                      *
*  Under no circumstances and under no legal theory, whether tort      *
*  (including negligence), contract, or otherwise, shall any           *
*  Contributor, or anyone who distributes Covered Software as          *
*  permitted above, be liable to You for any direct, indirect,         *
*  special, incidental, or consequential damages of any character      *
*  including, without limitation, damages for lost profits, loss of    *
*  goodwill, work stoppage, computer failure or malfunction, or any    *
*  and all other commercial damages or losses, even if such party      *
*  shall have been informed of the possibility of such damages. This   *
*  limitation of liability shall not apply to liability for death or   *
*  personal injury resulting from such party's negligence to the       *
*  extent applicable law prohibits such limitation. Some               *
*  jurisdictions do not allow the exclusion or limitation of           *
*  incidental or consequential damages, so this exclusion and          *
*  limitation may not apply to You.                                    *
*                                                                      *
************************************************************************

8. Litigation
-------------

Any litigation relating to this License may be brought only in the
courts of a jurisdiction where the defendant maintains its principal
place of business and such litigation shall be governed by laws of that
jurisdiction, without reference to its conflict-of-law provisions.
Nothing in this Section shall prevent a party's ability to bring
cross-claims or counter-claims.

9. Miscellaneous
----------------

This License represents the complete agreement concerning the subject
matter hereof. If any provision of this License is held to be
unenforceable, such provision shall be reformed only to the extent
necessary to make it enforceable. Any law or regulation which provides
that the language of a contract shall be construed against the drafter
shall not be used to construe this License against a Contributor.

10. Versions of the License
---------------------------

10.1. New Versions

Mozilla Foundation is the license steward. Except as provided in Section
10.3, no one other than the license steward has the right to modify or
publish new versions of this License. Each version will be given a
distinguishing version number.

10.2. Effect of New Versions

You may distribute the Covered Software under the terms of the version
of the License under which You originally received the Covered Software,
or under the terms of any subsequent version published by the license
steward.

10.3. Modified Versions

If you create software not governed by this License, and you want to
create a new license for such software, you may create and use a
modified version of this License if you rename the license and remove
any references to the name of the license steward (except to note that
such modified license differs from this License).

10.4. Distributing Source Code Form that is Incompatible With Secondary
Licenses

If You choose to distribute Source Code Form that is Incompatible With
Secondary Licenses under the terms of this version of the License, the
notice described in Exhibit B of this License must be attached.

Exhibit A - Source Code Form License Notice
-------------------------------------------

  This Source Code Form is subject to the terms of the Mozilla Public
  License, v. 2.0. If a copy of the MPL was not distributed with this
  file, You can obtain one at http://mozilla.org/MPL/2.0/.

If it is not possible or desirable to put the notice in a particular
file, then You may include the notice in a location (such as a LICENSE
file in a relevant directory) where a recipient would be likely to look
for such a notice.

You may add additional accurate notices of copyright ownership.

Exhibit B - "Incompatible With Secondary Licenses" Notice
---------------------------------------------------------

  This Source Code Form is "Incompatible With Secondary Licenses", as
  defined by the Mozilla Public License, v. 2.0.
```
