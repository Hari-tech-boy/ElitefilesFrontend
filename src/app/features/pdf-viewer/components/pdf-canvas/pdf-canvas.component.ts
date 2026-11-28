import {
  Component, Input, OnInit,
  signal, inject, DestroyRef, ElementRef, ViewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import * as pdfjsLib from 'pdfjs-dist';

@Component({
  selector: 'app-pdf-canvas',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="pdf-wrapper">
      @for (page of pages(); track page) {
        <canvas
          [id]="'pdf-page-' + page"
          class="pdf-page">
        </canvas>
      }
    </div>
  `,
  styles: [`
    .pdf-wrapper {
      width: 100%;
      overflow-y: auto;
      background: #525659; /* fixed on purpose: neutral PDF-viewer grey around the white paper, same in every theme */
      padding: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    .pdf-page {
      width: 100%;
      max-width: 800px;
      display: block;
      box-shadow: 0 4px 12px rgb(var(--shadow-rgb) / 0.4);
      user-select: none;
      -webkit-user-select: none;
    }
  `]
})
export class PdfCanvasComponent implements OnInit {
  @Input() arrayBuffer!: ArrayBuffer;
  @Input() password!: string;

  pages = signal<number[]>([]);
  private destroyRef = inject(DestroyRef);

  async ngOnInit() {
    await this.renderPDF();
  }

  async renderPDF() {
    try {
      const loadingTask = pdfjsLib.getDocument({
        data: this.arrayBuffer,
        password: this.password
      });

      const pdf = await loadingTask.promise;
      const numPages = pdf.numPages;

      // Set pages array to trigger canvas creation in template
      this.pages.set(Array.from({ length: numPages }, (_, i) => i + 1));

      // Wait for DOM to update then render each page
      setTimeout(async () => {
        for (let i = 1; i <= numPages; i++) {
          await this.renderPage(pdf, i);
        }
      }, 100);

    } catch (err: any) {
      console.error('PDF render error:', err);
    }
  }

  async renderPage(pdf: any, pageNum: number) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.5 });

    const canvas = document.getElementById(
      'pdf-page-' + pageNum
    ) as HTMLCanvasElement;

    if (!canvas) return;

    canvas.width = viewport.width;
    canvas.height = viewport.height;

    await page.render({
      canvasContext: canvas.getContext('2d')!,
      viewport
    }).promise;
  }
}
