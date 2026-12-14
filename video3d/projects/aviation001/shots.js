// 20s aviation preview (QA) — takeoff / cruise / foggy approach / ILS diagram.
window.SHOTS = [
  { id: 1, t0: 0,  t1: 5,  set: "mumbai",   cam: "crane-down",  focus: [0, 3, -5],   dist: 38, jet: true, action: "takeoff",        sky: "day",     fogD: 0.0022, text: "मुंबई — टेकऑफ़", date: "28 जनवरी 2026 · सुबह 8:10" },
  { id: 2, t0: 5,  t1: 10, set: "sky",      cam: "slow-orbit",  focus: [0, 30, 0],   dist: 30, jet: true, action: "cruise",         sky: "day",     fogD: 0.0012 },
  { id: 3, t0: 10, t1: 15, set: "baramati", cam: "crane-down",  focus: [0, 8, 78],   dist: 44, jet: true, action: "approach",       sky: "day",     fogD: 0.0085, fogC: 0xd8cfc2, fogLevel: 0.55, text: "बारामती — रनवे 11", date: "सुबह 8:36" },
  { id: 4, t0: 15, t1: 20, set: "ils",      cam: "crane-down",  focus: [0, 9, 175],  dist: 42, jet: true, action: "ils-misaligned", sky: "diagram", fogD: 0.0012, text: "ILS नहीं था" },
];
