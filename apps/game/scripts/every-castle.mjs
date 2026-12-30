export const everyCastle = ({ WARDROBE_SKIN_FAMILIES, REALM_RANKS, wardrobeFamilySkin }, aspectIds) =>
  WARDROBE_SKIN_FAMILIES.flatMap((family) =>
    (family.aspectMatched ? aspectIds : [null]).flatMap((aspect) =>
      REALM_RANKS.map((rank) => ({
        skin: wardrobeFamilySkin(family, aspect).id,
        code: family.code,
        aspect,
        rank,
      })),
    ),
  );
