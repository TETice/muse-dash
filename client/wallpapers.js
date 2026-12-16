// 31 张真实风景摄影每日轮换（Unsplash 现实摄影，与动态版同一批；仓库里压成 1920px WebP 控制体积）。
// 每张来源如下，图片字节在 assets/wallpapers/，不热链外部 CDN。
// 1. Swiss Alps lake reflection · Unsplash real photograph · JPEG 2048 1365 · https://www.valam.ch/wp-content/uploads/2023/01/ricardo-gomez-angel-TkSi_p-5HR0-unsplash-1-2048x1365.jpg
// 2. Namib desert dunes · Unsplash real photograph · JPEG 1920 1080 · https://www.theultimatetravelcompany.co.uk/wp-content/uploads/2023/12/HEADER-eelco-bohtlingk-Ad7zILS29v8-unsplash-1.jpg
// 3. ocean cliffs sunset · Unsplash real photograph · WEBP 2500 1667 · https://images.squarespace-cdn.com/content/v1/5b08f0e9266c07fe672e16ba/1744235788779-ZWEIDCNK8IP8H0M5OM07/unsplash-image-AEallbg9q_A.jpg?format=2500w
// 4. foggy forest mountains · Unsplash real photograph · WEBP 2500 1668 · https://images.squarespace-cdn.com/content/v1/68bddf365b80190de4d78c07/1758074811295-7CVSEXABBK2EGP96A0Z4/unsplash-image-jWD3o-Ht8ZA.jpg?format=2500w
// 5. Patagonia Fitz Roy lake · Unsplash real photograph · JPEG 2048 1402 · https://www.manify.nl/wp-content/uploads/2022/06/arto-marttinen-6Wt0kG2zK4A-unsplash-manify-scaled-1.jpg?x81977
// 6. Norway fjord village · Unsplash real photograph · WEBP 1920 1110 · https://a-ap.storyblok.com/f/3000419/a71674aa79/vidar-nordli-mathisen-ovafmryytxy-unsplash-scaled.jpg/m/1920x0/filters:quality(85)
// 7. Dolomites alpine lake · Unsplash real photograph · WEBP 2560 1600 · https://campingsassdlacia.it/imager/uploads/CSD/Territorio/8081/Dolomites-Matthias-schroder-unsplash_f68a1054df20defefbf894a31d975b7a.webp
// 8. Mount Fuji lake sunrise · Unsplash real photograph · WEBP 1664 951 · https://paris10.de/wp-content/uploads/2023/11/vien-dinh-cEtm45_n1lU-unsplash-e1698834702636.jpg.webp
// 9. Faroe Islands waterfall coast · Unsplash real photograph · JPEG 2048 1152 · https://skift.com/wp-content/uploads/2022/06/sebastian-boring-Y1N6Gl7K5CQ-unsplash-scaled.jpg
// 10. Antelope Canyon light · Unsplash real photograph · WEBP 2500 1667 · https://images.squarespace-cdn.com/content/v1/63579907e92a431593d4ee42/1780366150054-VTHFHBXOLRJNB1AGTOA3/unsplash-image-xKmy2IE5JKk.jpg?format=2500w
// 11. lavender field Provence · Unsplash real photograph · WEBP 2500 1047 · https://images.squarespace-cdn.com/content/v1/64cd136364bf7b159b3014b3/4cabb0e3-19b8-4e4d-9d47-3a5ad17b8d1d/unsplash-image-c1Jp-fo53U8.jpg?format=2500w
// 12. Iceland waterfall rainbow · Unsplash real photograph · JPEG 1920 1280 · https://assets.fly4free.com/wp-content/uploads/2025/11/nuno-antunes-Jv9OeJFS2IU-unsplash_Iceland.jpg
// 13. Canadian Rockies turquoise lake · Unsplash real photograph · WEBP 2500 1875 · https://images.squarespace-cdn.com/content/v1/63111a5650dc655face389dd/1668329544034-X9SRWLTGYDVJAN05BAY3/unsplash-image-6rC8fmNW3pk.jpg?format=2500w
// 14. Yosemite valley sunset · Unsplash real photograph · WEBP 2500 1667 · https://images.squarespace-cdn.com/content/v1/67e30143c74a284b172e0536/1744472080224-WD2EJ68R4SB05Z5JVRRU/unsplash-image-J9Z67z9C3PQ.jpg?format=2500w
// 15. snow peaks reflection · Unsplash real photograph · WEBP 2500 1068 · https://images.squarespace-cdn.com/content/v1/6219a6c65abd681ae80f390d/3db6dc44-868f-4732-966f-7396c284d0ff/unsplash-image-qOyx1lFLhn8.jpg?format=2500w
// 16. desert canyon sunrise · Unsplash real photograph · WEBP 2500 2000 · https://images.squarespace-cdn.com/content/v1/65c679a13108842bd68b1d09/636109a0-5089-48dc-81bd-a8364b9497ca/unsplash-image-jLFhVfIg7Gc.jpg?format=2500w
// 17. northern lights lake · Unsplash real photograph · JPEG 1536 1229 · https://rudolp.co.kr/wp-content/uploads/2023/04/dre-erwin-HvP3TnxvgIg-unsplash-1536x1229.jpg
// 18. starry night desert · Unsplash real photograph · WEBP 1920 974 · https://crds-media.imgix.net/2vGHjcLQ1uVPrnTSpaORTB/a99c2ade378caa8e41338b235fd98417/vincent-ledvina-qq_a0-lyq4Q-unsplash.jpg?auto=format,compress&w=1920&h=974&fit=crop&ixlib=imgixjs-3.3.2
// 19. autumn maple valley · Unsplash real photograph · WEBP 2500 1667 · https://images.squarespace-cdn.com/content/v1/637a8894e2bbb62e75f7fe62/1761755472167-FUV936A1TDH2K7N0ZGRJ/unsplash-image-fKzQsB11Tmo.jpg?format=2500w
// 20. turquoise lagoon island · Unsplash real photograph · WEBP 1920 1080 · https://media.coralbound.com/cdn-cgi/image/width=3840,quality=80,format=auto/https://media.coralbound.com/media/simon-spring-VbV23XGbyHQ-unsplash_resize_resize-1920x1080.webp
// 21. glacier lagoon Iceland · Unsplash real photograph · JPEG 2560 1707 · https://okdata.is/wp-content/uploads/2024/09/emma-francis-vpHCfunwDrQ-unsplash-scaled.jpg
// 22. rocky coast lighthouse · Unsplash real photograph · WEBP 2500 1690 · https://images.squarespace-cdn.com/content/v1/5d4b6394da02cc0001789e6c/1674857735491-UQS8U7YQHEXUKAIBMR0Y/unsplash-image-nMEN386HXfU.jpg?format=2500w
// 23. sunflower field sunset · Unsplash real photograph · JPEG 2560 1707 · https://osdein.gr/ydempeth/2022/09/samantha-kennedy-w5KG9UwMKtM-unsplash-scaled.jpg
// 24. canyon river bend · Unsplash real photograph · WEBP 2500 1406 · https://images.squarespace-cdn.com/content/v1/5f99840794f5280d3dba354e/9b00ed02-cb8e-44cc-87ee-077407b13239/tom-gainor-61H-x5GU1hs-unsplash.jpg?format=2500w
// 25. tropical beach palm coast · Unsplash real photograph · WEBP 2500 1667 · https://images.squarespace-cdn.com/content/v1/658f30f9d966766bd69dc7ae/1722552960357-8B8ZAGX2GGDL8OAIVNWN/unsplash-image-1VYdx37vOGQ.jpg?format=2500w
// 26. mountain road valley · Unsplash real photograph · WEBP 2500 1406 · https://images.squarespace-cdn.com/content/v1/68fbe9ef364f2340c0868809/1761770466625-I5GU7RG73K9FOJLLNFXJ/unsplash-image-AATLGHDZrJY.jpg?format=2500w
// 27. coastal town harbor · Unsplash real photograph · JPEG 3984 2654 · https://cdn.indebergen.nl/media/dgcakk4h/spencer-davis-hjhni35b4yy-unsplash.jpg
// 28. rice terraces sunrise · Unsplash real photograph · WEBP 1920 1280 · https://cr-website-live.azurewebsites.net/media/k0fgkczw/frans-daniels-a8ungj-3mou-unsplash.jpg?width=1920&rnd=133867911343800000&format=webp&quality=90
// 29. tea plantation mist · Unsplash real photograph · WEBP 1920 685 · https://media.audleytravel.com/-/media/images/home/inspiration/top-trip-ideas-for-2027/rohit-dey-_ien7zeya1e-unsplash_3000x1000.webp?q=60&w=1920&h=685
// 30. hot air balloons valley · Unsplash real photograph · JPEG 2000 1333 · https://demo.civicclarity.com/wp-content/uploads/2021/06/roxanne-desgagnes-0AmjcQTVfqY-unsplash.jpg
// 31. alpine village winter · Unsplash real photograph · JPEG 2074 1382 · https://lucarota.com/wp-content/uploads/2021/07/martina-mainetti-4mmjouz8mtq-unsplash-1.jpg
export const WALLPAPERS = Array.from({ length: 31 }, (_, i) =>
  `/assets/wallpapers/wallpaper-${String(i + 1).padStart(2, "0")}.webp`);
