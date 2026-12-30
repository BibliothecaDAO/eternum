const controllerClasses = new Set([
  0x24a9edbfa7082accfceabf6a92d7160086f346d622f28741bf1c651c412c9abn,
  0x32e17891b6cc89e0c3595a3df7cee760b5993744dc8dfef2bd4d443e65c0f40n,
  0x59e4405accdf565112fe5bf9058b51ab0b0e63665d280b816f9fe4119554b77n,
  0x3e0a04bab386eaa51a41abe93d8035dccc96bd9d216d44201266fe0b8ea1115n,
  0x511dd75da368f5311134dee2356356ac4da1538d2ad18aa66d57c47e3757d59n,
  0x743c83c41ce99ad470aa308823f417b2141e02e04571f5c0004e743556e7fafn,
]);

export const isControllerClass = (hash: string): boolean => controllerClasses.has(BigInt(hash));
