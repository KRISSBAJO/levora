/** Vite writes these files into the page as data, so a tablet needs nothing else. */
declare module '*?inline' {
  const data: string
  export default data
}
