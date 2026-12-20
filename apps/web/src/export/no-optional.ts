/**
 * Stand-in for jsPDF's optional HTML/SVG renderers (html2canvas, DOMPurify, canvg). The Decision Card PDF is
 * written with text calls only and never loads them, so they stay out of the bundle.
 */
const unavailable = () => {
  throw new Error('Not bundled: AQUA-GRID writes PDFs with text calls only.');
};
export default unavailable;
