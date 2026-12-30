import { REALMS_X_URL } from "@realms-world/chain";
import * as React from "react";
import { NavMain } from "@/components/layout/nav-main";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail } from "@/components/ui/sidebar";
import { Banknote, BookOpen, Castle, ClipboardPen, ExternalLink, LayoutDashboard, Vote } from "lucide-react";
import { appUrl } from "@/site/lib/app-links";
import { ETERNUM_SEASON_PASS } from "@/lib/constants";

const data = {
  assets: [
    {
      title: "Dashboard",
      url: "/account",
      icon: LayoutDashboard,
    },
    {
      title: "Realms",
      url: "/realms",
      icon: Castle,

      items: [
        {
          title: "Starknet Bridge",
          url: "/realms/bridge",
        },
        {
          title: "Claim Rewards",
          url: "/realms/claims",
        },
        {
          title: ETERNUM_SEASON_PASS,
          target: "_blank",
          url: "https://realms.market",
        },
      ],
    },
  ],

  lords: [
    {
      title: "veLords (staking)",
      url: "/velords",
      icon: Banknote,

      /* items: [
        {
          title: "Staking",
          url: "#",
        },
        {
          title: "Claim Rewards",
          url: "#",
        },
        {
          title: "Statistics",
          url: "#",
        },
      ],*/
    },
  ],

  governance: [
    {
      title: "Delegation",
      url: "/delegate/list",
      icon: ClipboardPen,

      items: [
        {
          title: "Delegate List",
          url: "/delegate/list",
        },
        {
          title: "Your Profile",
          url: "/delegate/profile",
        },
      ],
    },
    {
      title: "Proposals",
      url: "/proposal/list",
      icon: Vote,
      items: [
        {
          title: "List",
          url: "/proposal/list",
        },
      ],
    },
  ],
  information: [
    {
      title: "Quick Links",
      url: "#",
      icon: ExternalLink,

      items: [
        {
          title: "CoinGecko",
          url: "https://www.coingecko.com/en/coins/lords",
        },
        {
          title: "Merch Shop",
          url: "https://shop.realms.world/",
        },
        {
          title: "Discord",
          url: "https://discord.com/invite/realmsworld",
        },
        {
          title: "Twitter",
          url: REALMS_X_URL,
        },
        {
          title: "Github",
          url: "https://github.com/bibliothecaDAO",
        },
      ],
    },
    {
      title: "Documentation",
      url: "#",
      icon: BookOpen,
      items: [
        {
          title: "Realms.World",
          url: "https://realms.world",
        },
        {
          title: "Eternum",
          url: appUrl("/eternum"),
        },
        {
          title: "Developer",
          url: "https://docs.realms.party",
        },
      ],
    },
  ],
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar collapsible="icon" {...props} className="top-(--header-height) h-[calc(100svh-var(--header-height))]!">
      <SidebarHeader className="items-center"></SidebarHeader>
      <SidebarContent>
        <NavMain label="Game Assets" items={data.assets} />
        <NavMain label="Lords" items={data.lords} />
        <NavMain label="Governance" items={data.governance} />
        <NavMain label="Information" items={data.information} />
      </SidebarContent>
      <SidebarFooter>{/* <NavUser user={data.user} /> */}</SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
