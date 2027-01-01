import { TOTAL_CHAPTERS } from '../data/bibleBooks';
import {
  getMaxPlanDays,
  getReadingPlanMeta,
  type PlanMode,
  type PlanTrack,
} from '../data/readingPlans';

export interface ReadingPlanPdfOptions {
  planMode: PlanMode;
  tracks: PlanTrack[];
  startDate: string;
  totalReadCount: number;
  isChapterRead: (bookId: string, chapter: number) => boolean;
}

function createCheckboxCanvas(checked: boolean) {
  const shapes: any[] = [
    {
      type: 'rect',
      x: 0,
      y: 0.5,
      w: 8.5,
      h: 8.5,
      r: 1.2,
      lineWidth: 0.7,
      lineColor: checked ? '#9a5b13' : '#57534e',
      ...(checked ? { color: '#f6e9cf' } : {}),
    },
  ];

  if (checked) {
    shapes.push({
      type: 'polyline',
      lineWidth: 1.25,
      lineColor: '#9a5b13',
      lineCap: 'round',
      lineJoin: 'round',
      points: [
        { x: 1.9, y: 4.9 },
        { x: 3.6, y: 6.7 },
        { x: 6.8, y: 2.7 },
      ],
    });
  }

  return shapes;
}

export function buildReadingPlanDocDefinition(options: ReadingPlanPdfOptions): any {
  const { planMode, tracks, startDate, totalReadCount, isChapterRead } = options;
  const maxDays = getMaxPlanDays(tracks);
  const cols = tracks.slice(0, 4);
  const totalInPlan = cols.reduce((acc, t) => acc + t.chapters.length, 0) || TOTAL_CHAPTERS;
  const overallPercent = Math.round((totalReadCount / TOTAL_CHAPTERS) * 100);
  const planMeta = getReadingPlanMeta(planMode);
  const planLabel = planMeta.name;

  const headerRow: any[] = [
    {
      text: 'Dzień',
      style: 'tableHeader',
      alignment: 'center',
      valign: 'middle',
      margin: [0, 3, 0, 3],
    },
    ...cols.map((track) => ({
      text: `${track.shortName}\n(${track.chapters.length} rozdz.)`,
      style: 'tableHeader',
      alignment: 'left',
      margin: [2, 2, 2, 2],
    })),
  ];

  const bodyRows: any[][] = [headerRow];

  for (let day = 1; day <= maxDays; day++) {
    const idx = day - 1;
    const row: any[] = [
      {
        text: String(day),
        fontSize: 7,
        color: '#57534e',
        alignment: 'center',
        margin: [0, 1.5, 0, 0],
      },
    ];

    for (let t = 0; t < cols.length; t++) {
      const ch = cols[t]?.chapters[idx];
      if (!ch) {
        row.push({
          text: '—',
          fontSize: 7.5,
          color: '#a8a29e',
          alignment: 'center',
          margin: [0, 1, 0, 0],
        });
        continue;
      }

      const read = isChapterRead(ch.bookId, ch.chapter);
      row.push({
        columns: [
          {
            width: 11,
            canvas: createCheckboxCanvas(read),
            margin: [0, 0.2, 0, 0],
          },
          {
            width: '*',
            text: `${ch.bookName} ${ch.chapter}`,
            fontSize: 7.4,
            lineHeight: 1.15,
            bold: ch.chapter === 1,
            color: read ? '#78716c' : '#1c1917',
          },
        ],
        columnGap: 3,
      });
    }

    bodyRows.push(row);
  }

  return {
    pageSize: 'A4',
    pageOrientation: 'portrait',
    pageMargins: [22, 26, 22, 28],
    info: {
      title: `Słowo i Langusta — ${planLabel} (4 tory)`,
      author: 'Słowo i Langusta',
      subject: 'Harmonogram czytania Pisma Świętego do wydruku',
    },
    content: [
      {
        text: 'Słowo i Langusta — Plan czytania Biblii',
        fontSize: 16,
        bold: true,
        color: '#1c1917',
        margin: [0, 0, 0, 2],
      },
      {
        text: `${planMeta.name} · ${cols.length} ${cols.length === 1 ? 'tor' : cols.length < 5 ? 'tory' : 'torów'} · ${maxDays} dni · ${totalInPlan} rozdziałów`,
        fontSize: 9,
        color: '#57534e',
        margin: [0, 0, 0, 6],
      },
      {
        columns: [
          {
            width: 'auto',
            text: [
              { text: 'Data rozpoczęcia: ', color: '#78716c' },
              { text: startDate, bold: true, color: '#1c1917' },
              { text: '   |   Postęp: ', color: '#78716c' },
              {
                text: `${totalReadCount} / ${TOTAL_CHAPTERS} (${overallPercent}%)`,
                bold: true,
                color: '#1c1917',
              },
            ],
            fontSize: 8,
          },
          {
            width: '*',
            alignment: 'right',
            columns: [
              { width: '*', text: '' },
              {
                width: 'auto',
                columns: [
                  { width: 10, canvas: createCheckboxCanvas(false), margin: [0, 0.2, 0, 0] },
                  { width: 'auto', text: 'do przeczytania', fontSize: 7.5, color: '#57534e' },
                ],
                columnGap: 2,
                margin: [0, 0, 8, 0],
              },
              {
                width: 'auto',
                columns: [
                  { width: 10, canvas: createCheckboxCanvas(true), margin: [0, 0.2, 0, 0] },
                  { width: 'auto', text: 'przeczytane', fontSize: 7.5, color: '#57534e' },
                ],
                columnGap: 2,
              },
            ],
          },
        ],
        margin: [0, 0, 0, 8],
      },
      {
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: [28, ...cols.map(() => '*')],
          body: bodyRows,
        },
        layout: {
          fillColor: (rowIndex: number) => {
            if (rowIndex === 0) return '#1c1917';
            return rowIndex % 2 === 1 ? '#faf8f4' : null;
          },
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: (i: number) => (i === 0 || i === 1 ? '#1c1917' : '#d8d2c7'),
          vLineColor: () => '#d8d2c7',
          paddingLeft: () => 3,
          paddingRight: () => 3,
          paddingTop: () => 2.5,
          paddingBottom: () => 2.5,
        },
      },
    ],
    footer: (currentPage: number, pageCount: number) => ({
      margin: [22, 6, 22, 0],
      columns: [
        {
          text: 'Słowo i Langusta · langusta.pages.dev',
          fontSize: 7,
          color: '#78716c',
          alignment: 'left',
        },
        {
          text: `Strona ${currentPage} / ${pageCount}`,
          fontSize: 7,
          color: '#78716c',
          alignment: 'right',
        },
      ],
    }),
    styles: {
      tableHeader: {
        bold: true,
        fontSize: 7.8,
        color: '#ffffff',
        lineHeight: 1.2,
      },
    },
    defaultStyle: {
      font: 'Roboto',
      fontSize: 8,
    },
  };
}

export async function downloadReadingPlanPdf(options: ReadingPlanPdfOptions): Promise<void> {
  const pdfMakeModule = await import('pdfmake/build/pdfmake');
  const pdfFontsModule = await import('pdfmake/build/vfs_fonts');

  const pdfMake = (pdfMakeModule as any).default || pdfMakeModule;
  const vfs =
    (pdfFontsModule as any).default?.pdfMake?.vfs ||
    (pdfFontsModule as any).pdfMake?.vfs ||
    (pdfFontsModule as any).default ||
    pdfFontsModule;

  if (typeof pdfMake.addVirtualFileSystem === 'function') {
    pdfMake.addVirtualFileSystem(vfs);
  } else {
    pdfMake.vfs = vfs;
  }

  const docDefinition = buildReadingPlanDocDefinition(options);
  const fileName = `plan-czytania-biblii-${options.planMode}.pdf`;
  pdfMake.createPdf(docDefinition).download(fileName);
}
