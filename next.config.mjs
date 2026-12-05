/** @type {import('next').NextConfig} */
const nextConfig = {
  // Pages retirées : les favoris et liens déjà enregistrés mènent à la page qui les remplace
  async redirects() {
    const livraisons = ["/a-livrer", "/livraison", "/carte-tournee", "/supervision-livraison"].map((source) => ({
      source,
      destination: "/livraisons",
      permanent: false,
    }));
    return [...livraisons, { source: "/messagerie/:id*", destination: "/", permanent: false }];
  },
};
export default nextConfig;
