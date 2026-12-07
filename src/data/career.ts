/**
 * Work and education as one vessel: a trunk (newest first, the BSc is the
 * root) with branches for parallel periods. Awards.
 * Source: Daniele_Falcetta_AI_Engineer_CV.tex (September 2026); dates, Accenture
 * points, production status and awards as in the December 2026 CV, v4.10 (Daniele,
 * 2026-12-04 and 2026-12-07). Client names and internal project names stay out of
 * this file on purpose. The full detail is in the CV PDF; the site keeps one line
 * per stop.
 */
import type { L10n } from '../i18n/ui';
import type { LogoName } from '../components/Logo.astro';

export interface Stop {
  id: string;
  kind: 'work' | 'edu';
  title: L10n;
  /** English words at the start of the Italian title, read with English pronunciation. */
  enPrefix?: string;
  org: string;
  place?: L10n;
  /** Years; an L10n only for the open range ("2026–present"). */
  when: string | L10n;
  logos?: LogoName[];
  /** One line under the title. */
  summary?: L10n;
  /** Shown in a "Details" disclosure; at most 3 (Daniele, 2026-12-07). `**word**` is shown in bold. */
  points?: L10n[];
  /** Disclosure open by default. */
  open?: boolean;
  note?: L10n;
  /** Parallel periods, drawn as branches off this stop. */
  branches?: Stop[];
}

export const vessel: Stop[] = [
  {
    id: 'accenture',
    kind: 'work',
    title: { en: 'AI Decision Science Consultant', it: 'AI Decision Science Consultant' },
    org: 'Accenture, Data & AI',
    place: { en: 'Modena, Italy', it: 'Modena' },
    when: { en: '2026–present', it: '2026–oggi' },
    logos: ['accenture'],
    open: true,
    // 3 in production (document checks, damage model, claim opening); the banking RAG is a pilot.
    summary: {
      // A no-break space keeps each figure with the next word.
      en: '4\u00A0end-to-end systems for insurance and banking, 3\u00A0in\u00A0production.',
      it: '4\u00A0sistemi end-to-end per il settore assicurativo e bancario, 3\u00A0in\u00A0produzione.',
    },
    points: [
      {
        en: '**Requirements** gathering with business teams, functional analysis and regular **results presentations** to stakeholders',
        it: '**Raccolta dei requisiti** con il business, analisi funzionale e **presentazione periodica dei risultati** agli stakeholder',
      },
      {
        en: '**RAG assistants** and hybrid search over banking documentation; **document AI** for insurance claims: OCR and transcription of documents, emails and audio, signature detection, repair cost estimates from vehicle photos',
        it: '**Assistenti RAG** e ricerca ibrida sulla documentazione bancaria; **document AI** per i sinistri assicurativi: OCR e trascrizione di documenti, email e audio, rilevamento delle firme, stima dei costi di riparazione dalle foto dei veicoli',
      },
      {
        // Production is on Azure only; Google Cloud was the banking pilot (Daniele, 2026-12-04).
        en: '**Replacing LLMs** with more accurate models, chosen by statistical tests on the benchmark: k-NN for policy coverage, fine-tuned DINOv2 for damage estimation; **production on Azure ML**, real-time and batch, with CI/CD and monitoring',
        it: '**Sostituzione degli LLM** con modelli più accurati, scelti con test statistici sul benchmark: k-NN per le coperture di polizza, DINOv2 con fine-tuning per stimare i danni; **messa in produzione su Azure ML**, real-time e batch, con CI/CD e monitoraggio',
      },
    ],
  },
  {
    id: 'phd',
    kind: 'work',
    title: { en: 'AI Research Scientist (PhD)', it: 'Ricercatore AI (dottorato)' },
    org: 'Sorbonne Université & EURECOM',
    place: { en: 'Biot, France', it: 'Biot, Francia' },
    when: '2023–2026',
    logos: ['sorbonne', 'eurecom'],
    // The whole thesis, not one paper (Daniele, 2026-12-07). Sources: the thesis title ("From Annotation-Efficient
    // Selection to Population-Scale Insights") and the CV's PhD bullets. The 30% claim stays in research.ts.
    summary: {
      en: 'Deep learning for 3D brain-vessel imaging with limited annotations: active learning that reduces the labels needed, an open dataset and annotation framework, and graph-based vessel analysis at population scale.',
      it: 'Deep learning per l’imaging 3D dei vasi cerebrali con annotazioni limitate: active learning che riduce le etichette necessarie, un dataset e un framework di annotazione aperti, e analisi dei vasi basata su grafi su scala di popolazione.',
    },
    points: [
      {
        en: 'Teaching assistant for the graduate course “Machine Learning and Intelligent Systems” at EURECOM.',
        it: 'Assistente alla didattica nel corso magistrale “Machine Learning and Intelligent Systems” a EURECOM.',
      },
    ],
    branches: [
      {
        id: 'phd-degree',
        kind: 'edu',
        title: { en: 'PhD in Artificial Intelligence and Deep Learning', it: 'Dottorato in Intelligenza Artificiale e Deep Learning' },
        org: 'Sorbonne Université & EURECOM',
        when: '2023–2026',
        logos: ['sorbonne', 'eurecom'],
        note: { en: 'Thesis defended in 2026.', it: 'Tesi discussa nel 2026.' },
      },
    ],
  },
  {
    id: 'sap',
    kind: 'work',
    title: { en: 'AI Research Engineer Intern, NLP and Security', it: 'AI Research Engineer Intern (NLP e sicurezza)' },
    enPrefix: 'AI Research Engineer Intern',
    org: 'SAP Labs',
    place: { en: 'Sophia Antipolis, France', it: 'Sophia Antipolis, Francia' },
    when: '2022–2023',
    logos: ['sap'],
    summary: {
      en: 'MultiPath2Vec: an attention-based model that flags security vulnerabilities in code commits.',
      it: 'MultiPath2Vec: un modello basato su attention che individua vulnerabilità di sicurezza nei commit di codice.',
    },
    branches: [
      {
        id: 'msc',
        kind: 'edu',
        title: { en: 'MSc in Data Science and Engineering', it: 'Laurea magistrale in Data Science and Engineering' },
        org: 'Politecnico di Torino & EURECOM',
        when: '2020–2023',
        logos: ['polito', 'eurecom'],
        note: {
          en: 'Double degree; academic (2020) and mobility (2021) scholarships.',
          it: 'Doppia laurea; borsa di studio accademica (2020) e borsa di mobilità (2021).',
        },
      },
    ],
  },
  {
    id: 'bsc',
    kind: 'edu',
    title: { en: 'BSc in Biomedical Engineering', it: 'Laurea triennale in Ingegneria Biomedica' },
    org: 'Politecnico di Torino',
    when: '2017–2020',
    logos: ['polito'],
    note: { en: '“Talenti” honours programme.', it: 'Percorso di eccellenza “Talenti”.' },
  },
];

/** Every stop, trunk and branches, in page order. */
export const allStops = (stops: Stop[] = vessel): Stop[] =>
  stops.flatMap((s) => [s, ...allStops(s.branches ?? [])]);

export interface Award {
  title: L10n;
  detail: L10n;
  when: string;
}

export const awards: Award[] = [
  {
    // Daniele, 2026-12-07; the CV says "ISBI 2026 (oral)".
    title: { en: 'Oral presentation', it: 'Presentazione orale' },
    detail: { en: 'CaravelMetrics, ISBI 2026', it: 'CaravelMetrics, ISBI 2026' },
    when: '2026',
  },
  {
    title: { en: 'Best Paper Award', it: 'Best Paper Award' },
    detail: { en: 'MICCAI Deep Breast Workshop', it: 'MICCAI Deep Breast Workshop' },
    when: '2025',
  },
  {
    title: { en: 'Spotlight talk', it: 'Presentazione spotlight' },
    detail: { en: 'VesselVerse, MICCAI 2025', it: 'VesselVerse, MICCAI 2025' },
    when: '2025',
  },
  {
    title: { en: 'Doctoral Consortium finalist', it: 'Finalista al Doctoral Consortium' },
    detail: { en: 'MICCAI 2025', it: 'MICCAI 2025' },
    when: '2025',
  },
  {
    title: { en: 'Challenge co-organiser', it: 'Co-organizzatore della challenge' },
    detail: { en: 'TopBrain, MICCAI 2025: evaluation metrics and rules', it: 'TopBrain, MICCAI 2025: metriche di valutazione e regole' },
    when: '2024–2025',
  },
  {
    title: { en: 'World AI Cannes Festival', it: 'World AI Cannes Festival' },
    detail: { en: 'Presented PhD research', it: 'Presentazione della ricerca di dottorato' },
    when: '2024–2025',
  },
];
