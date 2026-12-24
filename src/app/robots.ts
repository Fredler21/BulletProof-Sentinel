import type { MetadataRoute } from "next";

/**
 * A bait trail. Honest crawlers obey these rules and never touch the listed
 * paths. Attackers read robots.txt to find "hidden" areas and walk straight
 * into the decoys. Reading robots.txt itself is never recorded.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/dashboard",
          "/admin",
          "/wp-admin",
          "/wp-login.php",
          "/xmlrpc.php",
          "/phpmyadmin",
          "/backup.zip",
          "/.env",
          "/.git/",
          "/api/v1/",
          "/upload.php",
        ],
      },
    ],
  };
}
