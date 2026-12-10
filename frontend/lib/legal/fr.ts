import type { CompanyInfo, LegalTexts } from "./types";

export function legalFr(c: CompanyInfo): LegalTexts {
  return {
    terms: {
      title: "Conditions d'utilisation",
      intro:
        "Ces conditions régissent l'utilisation du site Phoenix Mall et les achats que vous y effectuez. Veuillez les lire avant de créer un compte ou de passer une commande.",
      sections: [
        {
          title: "Qui sommes-nous",
          body: [
            "Phoenix Mall (la « Plateforme ») est une place de marché en ligne qui met en relation des vendeurs indépendants et des clients en Algérie. La Plateforme est exploitée par :",
            [
              `Société : ${c.legalName}`,
              `Registre du commerce (RC) n° : ${c.registerNumber}`,
              `Numéro d'identification fiscale (NIF) : ${c.taxId}`,
              `Adresse : ${c.address}`,
              `E-mail : ${c.email}`,
              `Téléphone : ${c.phone}`,
            ],
          ],
        },
        {
          title: "Acceptation des conditions",
          body: [
            "En naviguant sur la Plateforme, en créant un compte ou en passant une commande, vous acceptez ces conditions, ainsi que notre Politique de confidentialité et les pages Retours et Livraison. Si vous n'êtes pas d'accord, veuillez ne pas utiliser la Plateforme.",
          ],
        },
        {
          title: "Rôle de la Plateforme et des vendeurs",
          body: [
            "Les produits de la Plateforme sont proposés par des vendeurs indépendants, chacun avec sa propre page boutique. Lorsque vous passez commande, vous achetez auprès du ou des vendeurs concernés. Phoenix Mall fournit le site, le traitement des commandes, les notifications et le service client.",
            "Chaque vendeur est responsable de l'exactitude de ses annonces (description, prix, disponibilité) et de la conformité des produits à leur description. Nous pouvons retirer une annonce ou suspendre un vendeur qui ne respecte pas les règles.",
          ],
        },
        {
          title: "Votre compte",
          body: [
            [
              "Donnez des informations exactes lors de l'inscription et tenez-les à jour.",
              "Confirmez votre adresse e-mail grâce au lien que nous vous envoyons.",
              "Gardez votre mot de passe secret et prévenez-nous immédiatement si vous pensez qu'une autre personne utilise votre compte.",
              "Vous êtes responsable de tout ce qui est fait depuis votre compte.",
            ],
            "Nous pouvons désactiver un compte qui enfreint ces conditions ou qui est utilisé pour une fraude ou un abus.",
          ],
        },
        {
          title: "Commandes et formation de l'achat",
          body: [
            "Passer commande constitue une offre d'achat des produits de votre panier aux prix affichés. Une commande comprenant plusieurs vendeurs est divisée en une partie par vendeur. Chaque vendeur confirme et prépare sa partie, et la commande passe par les statuts En attente, Confirmée, Expédiée et Livrée. Vous êtes informé de chaque changement dans votre compte et par e-mail.",
            "La vente de chaque partie est conclue lorsque son vendeur la confirme. Un vendeur peut annuler sa partie, et nous vous le signalerons, si le produit est indisponible, en cas d'erreur manifeste de prix ou de description, ou si vous êtes injoignable.",
          ],
        },
        {
          title: "Prix et paiement",
          body: [
            "Les prix sont en dinars algériens (DA) et sont fixés par les vendeurs. Les frais de livraison sont affichés avant la confirmation de la commande, et il n'y a qu'un seul frais de livraison par commande, quel que soit le nombre de vendeurs.",
            "Pour le moment, le paiement se fait uniquement à la livraison, en espèces : vous payez le total au livreur à la réception. Si nous ajoutons d'autres moyens de paiement, comme les cartes Edahabia ou CIB, ces conditions seront mises à jour.",
          ],
        },
        {
          title: "Livraison, annulation et retours",
          body: [
            "La livraison est décrite sur la page Livraison. L'annulation d'une commande et le retour d'un produit sont décrits sur la page Retours. Rien dans ces conditions ne limite les droits que la loi vous reconnaît en tant que consommateur.",
          ],
        },
        {
          title: "Règles d'utilisation",
          body: [
            "Vous vous engagez à ne pas :",
            [
              "fournir de fausses informations ou passer de fausses commandes ;",
              "passer de façon répétée des commandes que vous n'avez pas l'intention de recevoir ;",
              "tenter d'accéder aux comptes d'autrui, ou perturber ou surcharger la Plateforme ;",
              "copier ou collecter le contenu de la Plateforme par des moyens automatisés ;",
              "utiliser la Plateforme à des fins illégales.",
            ],
          ],
        },
        {
          title: "Règles pour les vendeurs",
          body: [
            "Les vendeurs de la Plateforme doivent :",
            [
              "être légalement autorisés à exercer le commerce ;",
              "ne proposer que des produits licites, avec des descriptions, prix et stocks exacts ;",
              "traiter rapidement les commandes et indiquer des statuts conformes à la réalité ;",
              "utiliser les données des clients uniquement pour préparer et livrer la commande ;",
              "respecter le droit de la consommation, y compris les retours et le droit légal de rétractation.",
            ],
          ],
        },
        {
          title: "Propriété intellectuelle",
          body: [
            "Le design, le logo et le logiciel de la Plateforme appartiennent à Phoenix Mall ou à ses concédants. Les vendeurs conservent leurs droits sur leurs contenus et nous autorisent à les afficher sur la Plateforme. Vous ne pouvez pas les copier ou les réutiliser sans autorisation.",
          ],
        },
        {
          title: "Responsabilité",
          body: [
            "Nous faisons le nécessaire pour que la Plateforme soit disponible et exacte, mais nous ne pouvons garantir qu'elle ne sera jamais interrompue ni exempte d'erreurs. Dans la mesure permise par la loi, nous ne sommes pas responsables des dommages causés par les produits ou le comportement d'un vendeur au-delà de notre rôle d'exploitant de la Plateforme. Rien ici ne limite une responsabilité qui ne peut être exclue par la loi.",
          ],
        },
        {
          title: "Modification des conditions",
          body: [
            "Nous pouvons mettre à jour ces conditions. La date en haut de la page indique la dernière version. Les commandes déjà passées restent soumises aux conditions en vigueur au moment de la commande.",
          ],
        },
        {
          title: "Droit applicable et litiges",
          body: [
            "Ces conditions sont régies par le droit algérien. En cas de problème, contactez-nous d'abord et nous chercherons une solution. À défaut, les juridictions algériennes compétentes sont saisies. Vous pouvez aussi vous adresser aux autorités de protection du consommateur.",
          ],
        },
        {
          title: "Contact",
          body: [
            `E-mail : ${c.email} — Téléphone : ${c.phone} — Adresse : ${c.address}`,
          ],
        },
      ],
    },

    privacy: {
      title: "Politique de confidentialité",
      intro:
        "Cette politique explique quelles données personnelles Phoenix Mall collecte, pourquoi, qui peut les voir et quels sont vos droits selon la loi algérienne n° 18-07 relative à la protection des personnes physiques dans le traitement des données à caractère personnel.",
      sections: [
        {
          title: "Responsable du traitement",
          body: [
            `${c.legalName} (RC ${c.registerNumber}, NIF ${c.taxId}), ${c.address}, exploite Phoenix Mall et est responsable du traitement de vos données personnelles. Contact : ${c.email}.`,
          ],
        },
        {
          title: "Données collectées",
          body: [
            [
              "Compte : votre nom, adresse e-mail et mot de passe. Le mot de passe n'est conservé que sous forme d'empreinte irréversible : personne, y compris nous, ne peut le lire. Nous enregistrons aussi si votre e-mail est confirmé.",
              "Commandes : votre nom, numéro de téléphone, wilaya, commune, adresse de livraison, note de livraison facultative, produits commandés, montants et historique des commandes.",
              "Données techniques : votre adresse IP et des informations sur l'appareil dans les journaux de sécurité (par exemple les tentatives de connexion échouées), et le cookie de session qui vous garde connecté.",
              "Les messages que vous envoyez à notre support.",
            ],
          ],
        },
        {
          title: "Pourquoi nous les utilisons",
          body: [
            [
              "créer et gérer votre compte et le sécuriser ;",
              "traiter, livrer et suivre vos commandes ;",
              "vous envoyer les e-mails de compte (confirmation d'e-mail, réinitialisation du mot de passe) et les notifications de commande, dans la Plateforme et par e-mail ;",
              "prévenir la fraude et les abus et protéger la Plateforme ;",
              "respecter nos obligations légales, comptables et fiscales.",
            ],
            "Nous nous fondons sur votre consentement, sur la nécessité d'exécuter votre commande et sur nos obligations légales. Nous n'utilisons pas vos données à des fins publicitaires et nous ne les vendons jamais.",
          ],
        },
        {
          title: "Qui reçoit vos données",
          body: [
            [
              "Les vendeurs : uniquement les informations de livraison de la commande (nom, téléphone, adresse, note) et les produits concernés, et seulement pour leur propre partie de la commande. Un vendeur ne voit plus vos informations dès qu'il annule sa partie.",
              "Les services de livraison, lorsque c'est nécessaire pour livrer votre commande.",
              "Les prestataires techniques qui hébergent la Plateforme, stockent les données et les images et envoient des e-mails pour nous. Ils agissent selon nos instructions.",
              "Les autorités publiques, lorsque la loi l'exige.",
            ],
          ],
        },
        {
          title: "Transferts hors d'Algérie",
          body: [
            "Certains de nos prestataires techniques exploitent des serveurs situés hors d'Algérie. Tout transfert de données personnelles est effectué dans les conditions fixées par la loi n° 18-07.",
          ],
        },
        {
          title: "Cookies",
          body: [
            "Nous n'utilisons que les cookies nécessaires au fonctionnement de la Plateforme : le cookie de session qui vous garde connecté (sécurisé et illisible par les scripts) et votre choix de langue. Nous n'utilisons actuellement aucun cookie publicitaire ni de suivi tiers. Si cela change, nous mettrons cette page à jour. Si vous supprimez ces cookies, vous serez simplement déconnecté.",
          ],
        },
        {
          title: "Durée de conservation",
          body: [
            "Les données de votre compte sont conservées tant que votre compte est actif. Les données de commande sont conservées le temps nécessaire au traitement de la commande, aux éventuelles réclamations et à nos obligations comptables légales. Les sessions de connexion prennent fin après 7 jours d'inactivité et au plus tard 30 jours après la connexion. Vous pouvez demander la suppression de votre compte ; nous pouvons conserver les données que la loi nous oblige à garder.",
          ],
        },
        {
          title: "Comment nous les protégeons",
          body: [
            "Nous utilisons des connexions chiffrées (HTTPS), ne conservons les mots de passe que sous forme d'empreintes, limitons les tentatives de connexion et vous permettons de vous déconnecter de tous vos appareils. Aucun système n'est totalement sûr, mais nous nous efforçons de protéger vos données.",
          ],
        },
        {
          title: "Vos droits",
          body: [
            "Selon la loi n° 18-07, vous avez le droit d'être informé de l'usage de vos données, d'y accéder, de les faire rectifier, de vous opposer à leur utilisation pour des motifs légitimes et de retirer votre consentement. Pour exercer ces droits, écrivez-nous à l'adresse e-mail ci-dessous. Vous pouvez aussi saisir l'Autorité nationale de protection des données à caractère personnel (ANPDP).",
          ],
        },
        {
          title: "Enfants",
          body: [
            "La Plateforme n'est pas destinée aux enfants. Un mineur ne doit l'utiliser qu'avec l'accord et sous la surveillance d'un parent ou d'un représentant légal.",
          ],
        },
        {
          title: "Modification de cette politique",
          body: [
            "Nous pouvons mettre à jour cette politique. La date en haut de la page indique la dernière version.",
          ],
        },
        {
          title: "Contact",
          body: [
            `E-mail : ${c.email} — Téléphone : ${c.phone} — Adresse : ${c.address}`,
          ],
        },
      ],
    },

    returns: {
      title: "Retours et remboursements",
      intro:
        "Comment annuler une commande, retourner un produit et être remboursé.",
      sections: [
        {
          title: "Annuler une commande",
          body: [
            "Vous pouvez annuler vous-même une commande depuis la page Mes commandes de votre compte tant qu'elle est en attente, c'est-à-dire qu'aucun vendeur ne l'a encore confirmée. C'est gratuit et le stock est remis à disposition automatiquement.",
            "Une fois la commande confirmée ou expédiée, contactez notre support. Avec le paiement à la livraison, vous pouvez aussi refuser le colis à son arrivée, sans rien payer. Merci de ne le faire que pour une bonne raison : des refus répétés peuvent entraîner des restrictions sur votre compte.",
          ],
        },
        {
          title: "Votre droit légal de rétractation",
          body: [
            "Le droit algérien (la loi n° 18-05 sur le commerce électronique et la loi n° 09-03 sur la protection du consommateur, modifiée) reconnaît aux consommateurs un droit de rétractation dans des conditions déterminées. Rien sur cette page ne limite ce droit.",
          ],
        },
        {
          title: "Notre politique de retour",
          body: [
            `Vous pouvez demander à retourner un produit dans les ${c.returnDays} jours suivant sa réception, à condition que :`,
            [
              "il soit inutilisé, dans son état et son emballage d'origine, avec tous ses accessoires ;",
              "vous ayez votre numéro de commande.",
            ],
            "Sauf disposition contraire de la loi, certains produits ne peuvent pas être retournés : les articles d'hygiène ou de santé une fois ouverts, les denrées périssables et les articles faits sur mesure ou personnalisés, sauf s'ils sont défectueux.",
          ],
        },
        {
          title: "Produit endommagé, défectueux ou erroné",
          body: [
            "Vérifiez votre colis à la réception. Si un produit est endommagé, défectueux, incomplet ou différent de votre commande, prévenez-nous au plus vite, dans le délai de retour ci-dessus, avec votre numéro de commande et des photos. Nous ou le vendeur le remplacerons ou vous rembourserons, et le retour ne vous coûte rien.",
          ],
        },
        {
          title: "Comment demander un retour",
          body: [
            [
              `Contactez-nous à ${c.email} ou au ${c.phone} avec votre numéro de commande et le motif.`,
              "Nous vous répondons et vous indiquons comment et où envoyer le produit. Merci de ne pas l'envoyer avant.",
              "Dès que nous recevons et vérifions le produit, nous lançons votre remboursement.",
            ],
            "Pour un retour qui n'est pas dû à un défaut ou à une erreur, nous vous confirmons les modalités pratiques, y compris les éventuels frais de retour autorisés par la loi, avant tout envoi.",
          ],
        },
        {
          title: "Remboursements",
          body: [
            `Après réception et vérification du produit retourné, le prix du produit vous est remboursé dans un délai de ${c.refundDays} jours. Le paiement se faisant en espèces à la livraison, le remboursement s'effectue par virement bancaire, compte postal (CCP) ou un autre moyen convenu avec vous. Les frais de livraison sont aussi remboursés lorsque le retour est dû à un défaut ou à une erreur, ou lorsque la commande a été annulée avant la livraison.`,
            "Si nous ajoutons plus tard le paiement en ligne, les remboursements seront effectués sur la même carte ou le même compte.",
          ],
        },
        {
          title: "Questions",
          body: [`E-mail : ${c.email} — Téléphone : ${c.phone}`],
        },
      ],
    },

    delivery: {
      title: "Livraison",
      intro:
        "Où nous livrons, combien cela coûte, combien de temps cela prend et que faire à l'arrivée de votre commande.",
      sections: [
        {
          title: "Zones de livraison",
          body: [
            "Nous livrons dans les wilayas actuellement disponibles. Lors de la commande, vous choisissez votre wilaya et votre commune. Si votre wilaya n'est pas disponible, la commande ne peut pas être passée.",
          ],
        },
        {
          title: "Options et frais de livraison",
          body: [
            "Vous pouvez choisir la livraison en bureau de livraison ou à domicile. Les frais dépendent de votre wilaya et de l'option choisie. Ils sont affichés avant la confirmation de la commande.",
            "Il n'y a qu'un seul frais de livraison par commande, même si elle contient des produits de plusieurs vendeurs. Si les frais changent pendant votre commande, il vous est demandé de vérifier le nouveau total avant de confirmer.",
          ],
        },
        {
          title: "Délais de livraison",
          body: [
            `Le délai habituel est de ${c.deliveryMinDays} à ${c.deliveryMaxDays} jours ouvrables après la confirmation de votre commande par le vendeur. C'est une estimation : elle dépend de votre wilaya, du temps de préparation du vendeur et du service de livraison. Les produits de vendeurs différents peuvent arriver séparément.`,
            "En cas de retard important, nous vous le signalerons.",
          ],
        },
        {
          title: "Suivre votre commande",
          body: [
            "Votre commande passe par les statuts suivants : En attente, Confirmée, Expédiée, Livrée (ou Annulée). Vous les voyez dans votre compte et recevez une notification à chaque changement, dans la Plateforme et par e-mail à votre adresse confirmée.",
          ],
        },
        {
          title: "Paiement à la livraison",
          body: [
            "Le paiement se fait en espèces à la livraison, en dinars algériens. Vous payez le total (produits plus frais de livraison) au livreur à la réception. Merci de prévoir le montant.",
          ],
        },
        {
          title: "À la réception",
          body: [
            "Vérifiez le colis avant de l'accepter. Il peut vous être demandé de confirmer la réception de la commande. Si le colis est manifestement endommagé, vous pouvez le refuser et nous contacter. Pour tout autre problème, suivez la page Retours.",
          ],
        },
        {
          title: "Si nous ne parvenons pas à vous joindre",
          body: [
            "Merci de saisir un numéro de téléphone et une adresse corrects et de garder votre téléphone allumé : le service de livraison peut vous appeler. Si la livraison échoue après plusieurs tentatives, la commande peut être annulée et les produits remis en stock. Des échecs de livraison répétés peuvent entraîner des restrictions sur votre compte.",
          ],
        },
        {
          title: "Contact",
          body: [`E-mail : ${c.email} — Téléphone : ${c.phone}`],
        },
      ],
    },
  };
}
