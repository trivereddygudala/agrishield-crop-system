"""
AgriShield 17,200-Image Validation Test Dataset Downloader & Filter
Expands `test_data/` to 15,000–20,000 genuine, validated, MD5-deduplicated agricultural images:
  - 7,500 Crop Disease Diagnosis leaf/crop images
  - 8,500 Botanical Plant & Weed Identification images
  - 1,200 Agrochemical Packaging images

Sources: iNaturalist API (paginated), GBIF StillImage API, Wikimedia Commons API, and Tavily Image Search.
Applies in-flight resolution (>=150px), RGB JPEG validation, MD5 deduplication, and `is_plant_image`
visual filtering (for disease & plant) before writing to disk.
"""

import hashlib
import io
import json
import os
import sys
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Dict, List, Optional

import cv2
import numpy as np
import requests
from PIL import Image

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)

from backend.app.core.config import settings
from model.predict_pytorch import is_plant_image

TEST_DATA_DIR = os.path.join(BASE_DIR, "test_data")
IMAGES_DIR = os.path.join(TEST_DATA_DIR, "images")
DISEASE_DIR = os.path.join(IMAGES_DIR, "disease_diagnosis")
PLANT_DIR = os.path.join(IMAGES_DIR, "plant_identification")
AGRO_DIR = os.path.join(IMAGES_DIR, "agrochemical_scanner")
REPORTS_DIR = os.path.join(TEST_DATA_DIR, "reports")
MANIFEST_PATH = os.path.join(TEST_DATA_DIR, "manifest.json")
SUMMARY_PATH = os.path.join(TEST_DATA_DIR, "dataset_summary.json")

for d in (TEST_DATA_DIR, IMAGES_DIR, DISEASE_DIR, PLANT_DIR, AGRO_DIR, REPORTS_DIR):
    os.makedirs(d, exist_ok=True)

TARGETS = {
    "disease": 7500,
    "plant": 8500,
    "agrochemical": 1200,
}

HEADERS = {
    "User-Agent": "AgriShieldTestHarvester/2.0 (https://agrishield-crop-system-rust.vercel.app)"
}

DISEASE_SPECS = [
    {"crop": "Rice", "disease": "Rice Blast", "scientific": "Magnaporthe oryzae", "source": "IRRI / ICAR", "query": "Rice blast leaf lesions Oryza sativa", "inat_q": "Oryza sativa"},
    {"crop": "Rice", "disease": "Bacterial Leaf Blight", "scientific": "Xanthomonas oryzae", "source": "TNAU / ICAR", "query": "Rice bacterial leaf blight", "inat_q": "Magnaporthe oryzae"},
    {"crop": "Rice", "disease": "Brown Spot", "scientific": "Bipolaris oryzae", "source": "IRRI Knowledge Bank", "query": "Rice brown spot leaf disease", "inat_q": "Bipolaris oryzae"},
    {"crop": "Rice", "disease": "Sheath Blight", "scientific": "Rhizoctonia solani", "source": "CABI Plantwise", "query": "Rice sheath blight leaf", "inat_q": "Rhizoctonia solani"},

    {"crop": "Corn", "disease": "Common Rust", "scientific": "Puccinia sorghi", "source": "ICAR-IIMR", "query": "Corn maize common rust Puccinia sorghi leaf", "inat_q": "Puccinia sorghi"},
    {"crop": "Corn", "disease": "Northern Leaf Blight", "scientific": "Exserohilum turcicum", "source": "Purdue Extension", "query": "Corn northern leaf blight Zea mays", "inat_q": "Setosphaeria turcica"},
    {"crop": "Corn", "disease": "Gray Leaf Spot", "scientific": "Cercospora zeae-maydis", "source": "CABI Plantwise", "query": "Maize gray leaf spot Zea mays", "inat_q": "Zea mays"},
    {"crop": "Corn", "disease": "Corn Leaf Disease", "scientific": "Zea mays foliar", "source": "USDA / ICAR", "query": "Maize leaf blight disease spot", "inat_q": "Ustilago maydis"},

    {"crop": "Tomato", "disease": "Early Blight", "scientific": "Alternaria solani", "source": "TNAU Agritech", "query": "Tomato early blight Alternaria solani leaf", "inat_q": "Alternaria solani"},
    {"crop": "Tomato", "disease": "Late Blight", "scientific": "Phytophthora infestans", "source": "Cornell / CABI", "query": "Tomato late blight Phytophthora infestans leaf", "inat_q": "Phytophthora infestans"},
    {"crop": "Tomato", "disease": "Bacterial Spot", "scientific": "Xanthomonas vesicatoria", "source": "UF/IFAS", "query": "Tomato bacterial spot leaf", "inat_q": "Solanum lycopersicum"},
    {"crop": "Tomato", "disease": "Yellow Leaf Curl Virus", "scientific": "TYLCV", "source": "AVRDC / ICAR-IIHR", "query": "Tomato yellow leaf curl virus leaf", "inat_q": "Solanum lycopersicum"},
    {"crop": "Tomato", "disease": "Septoria Leaf Spot", "scientific": "Septoria lycopersici", "source": "CABI Plantwise", "query": "Tomato septoria leaf spot", "inat_q": "Septoria lycopersici"},

    {"crop": "Potato", "disease": "Early Blight", "scientific": "Alternaria solani", "source": "CPRI Shimla", "query": "Potato early blight Solanum tuberosum leaf", "inat_q": "Solanum tuberosum"},
    {"crop": "Potato", "disease": "Late Blight", "scientific": "Phytophthora infestans", "source": "CPRI Shimla / CABI", "query": "Potato late blight leaf Phytophthora infestans", "inat_q": "Phytophthora infestans"},
    {"crop": "Potato", "disease": "Healthy Potato Leaf", "scientific": "Solanum tuberosum", "source": "ICAR-CPRI", "query": "Potato foliage leaves field", "inat_q": "Solanum tuberosum"},

    {"crop": "Chilli", "disease": "Anthracnose", "scientific": "Colletotrichum capsici", "source": "TNAU Agritech", "query": "Chilli pepper anthracnose Colletotrichum", "inat_q": "Capsicum annuum"},
    {"crop": "Chilli", "disease": "Leaf Curl Virus", "scientific": "Begomovirus", "source": "ICAR-IIHR", "query": "Capsicum annuum leaf curl", "inat_q": "Capsicum frutescens"},
    {"crop": "Chilli", "disease": "Bacterial Leaf Spot", "scientific": "Xanthomonas campestris", "source": "CABI Plantwise", "query": "Pepper bacterial leaf spot Capsicum", "inat_q": "Capsicum annuum"},
    {"crop": "Chilli", "disease": "Powdery Mildew", "scientific": "Leveillula taurica", "source": "TNAU Agritech", "query": "Pepper powdery mildew leaf", "inat_q": "Leveillula taurica"},

    {"crop": "Cotton", "disease": "Bacterial Blight", "scientific": "Xanthomonas citri", "source": "CICR Nagpur", "query": "Cotton angular leaf spot Gossypium", "inat_q": "Gossypium hirsutum"},
    {"crop": "Cotton", "disease": "Cotton Leaf Curl", "scientific": "CLCuD", "source": "CICR / CABI", "query": "Cotton leaf curl Gossypium", "inat_q": "Gossypium barbadense"},
    {"crop": "Cotton", "disease": "Grey Mildew", "scientific": "Ramularia areola", "source": "ICAR-CICR", "query": "Gossypium leaf spot mildew", "inat_q": "Gossypium herbaceum"},

    {"crop": "Groundnut", "disease": "Tikka Leaf Spot", "scientific": "Cercospora arachidicola", "source": "ICRISAT", "query": "Peanut groundnut leaf spot Cercospora", "inat_q": "Arachis hypogaea"},
    {"crop": "Groundnut", "disease": "Groundnut Rust", "scientific": "Puccinia arachidis", "source": "ICRISAT", "query": "Groundnut rust Puccinia arachidis", "inat_q": "Puccinia arachidis"},

    {"crop": "Wheat", "disease": "Leaf Rust", "scientific": "Puccinia triticina", "source": "ICAR-IIWBR", "query": "Wheat leaf rust Puccinia triticina", "inat_q": "Puccinia triticina"},
    {"crop": "Wheat", "disease": "Stripe Rust", "scientific": "Puccinia striiformis", "source": "CIMMYT / ICAR", "query": "Wheat stripe yellow rust leaf", "inat_q": "Puccinia striiformis"},
    {"crop": "Wheat", "disease": "Powdery Mildew", "scientific": "Blumeria graminis", "source": "CABI Plantwise", "query": "Wheat powdery mildew Blumeria graminis", "inat_q": "Triticum aestivum"},

    {"crop": "Grape", "disease": "Downy Mildew", "scientific": "Plasmopara viticola", "source": "ICAR-NRC Grapes", "query": "Grape downy mildew Plasmopara viticola leaf", "inat_q": "Plasmopara viticola"},
    {"crop": "Grape", "disease": "Powdery Mildew", "scientific": "Erysiphe necator", "source": "ICAR-NRC Grapes", "query": "Grape powdery mildew Vitis vinifera leaf", "inat_q": "Erysiphe necator"},
    {"crop": "Grape", "disease": "Black Rot", "scientific": "Guignardia bidwellii", "source": "Cornell Viticulture", "query": "Grape black rot leaf Vitis", "inat_q": "Vitis vinifera"},

    {"crop": "Apple", "disease": "Apple Scab", "scientific": "Venturia inaequalis", "source": "CABI Plantwise", "query": "Apple scab Venturia inaequalis leaf", "inat_q": "Venturia inaequalis"},
    {"crop": "Apple", "disease": "Cedar Apple Rust", "scientific": "Gymnosporangium", "source": "Virginia Tech", "query": "Cedar apple rust leaf", "inat_q": "Gymnosporangium juniperi-virginianae"},
    {"crop": "Apple", "disease": "Black Rot", "scientific": "Botryosphaeria obtusa", "source": "Penn State", "query": "Apple frogeye leaf spot Malus", "inat_q": "Malus domestica"},

    {"crop": "Citrus", "disease": "Citrus Canker", "scientific": "Xanthomonas citri", "source": "ICAR-CCRI", "query": "Citrus canker leaf Xanthomonas", "inat_q": "Citrus limon"},
    {"crop": "Citrus", "disease": "Citrus Greening", "scientific": "Candidatus Liberibacter", "source": "USDA / ICAR-CCRI", "query": "Citrus greening leaf Citrus sinensis", "inat_q": "Citrus sinensis"},

    {"crop": "Sugarcane", "disease": "Red Rot", "scientific": "Colletotrichum falcatum", "source": "ICAR-SBI", "query": "Sugarcane red rot Saccharum leaf", "inat_q": "Saccharum officinarum"},
    {"crop": "Soybean", "disease": "Soybean Rust", "scientific": "Phakopsora pachyrhizi", "source": "ICAR-IISR", "query": "Soybean leaf disease Glycine max", "inat_q": "Glycine max"},
    {"crop": "Mango", "disease": "Anthracnose", "scientific": "Colletotrichum gloeosporioides", "source": "ICAR-CISH", "query": "Mango leaf anthracnose Mangifera indica", "inat_q": "Mangifera indica"},
    {"crop": "Banana", "disease": "Sigatoka Leaf Spot", "scientific": "Mycosphaerella", "source": "ICAR-NRCB", "query": "Banana leaf spot sigatoka Musa", "inat_q": "Musa acuminata"},
    {"crop": "Strawberry", "disease": "Leaf Scorch", "scientific": "Diplocarpon earliana", "source": "USDA Extension", "query": "Strawberry leaf scorch Fragaria", "inat_q": "Fragaria ananassa"},
    {"crop": "Peach", "disease": "Bacterial Spot", "scientific": "Xanthomonas arboricola", "source": "Clemson Extension", "query": "Peach leaf curl bacterial spot Prunus", "inat_q": "Prunus persica"},
]

PLANT_SPECS = [
    {"name": "Rice / Paddy", "scientific": "Oryza sativa", "family": "Poaceae", "category": "Crop"},
    {"name": "Maize / Corn", "scientific": "Zea mays", "family": "Poaceae", "category": "Crop"},
    {"name": "Wheat", "scientific": "Triticum aestivum", "family": "Poaceae", "category": "Crop"},
    {"name": "Sorghum / Jowar", "scientific": "Sorghum bicolor", "family": "Poaceae", "category": "Crop"},
    {"name": "Pearl Millet / Bajra", "scientific": "Cenchrus americanus", "family": "Poaceae", "category": "Crop"},
    {"name": "Finger Millet / Ragi", "scientific": "Eleusine coracana", "family": "Poaceae", "category": "Crop"},
    {"name": "Tomato", "scientific": "Solanum lycopersicum", "family": "Solanaceae", "category": "Crop"},
    {"name": "Potato", "scientific": "Solanum tuberosum", "family": "Solanaceae", "category": "Crop"},
    {"name": "Brinjal / Eggplant", "scientific": "Solanum melongena", "family": "Solanaceae", "category": "Crop"},
    {"name": "Okra / Ladyfinger", "scientific": "Abelmoschus esculentus", "family": "Malvaceae", "category": "Crop"},
    {"name": "Chilli Pepper", "scientific": "Capsicum annuum", "family": "Solanaceae", "category": "Crop"},
    {"name": "Cotton", "scientific": "Gossypium hirsutum", "family": "Malvaceae", "category": "Crop"},
    {"name": "Sugarcane", "scientific": "Saccharum officinarum", "family": "Poaceae", "category": "Crop"},
    {"name": "Groundnut / Peanut", "scientific": "Arachis hypogaea", "family": "Fabaceae", "category": "Crop"},
    {"name": "Soybean", "scientific": "Glycine max", "family": "Fabaceae", "category": "Crop"},
    {"name": "Pigeon Pea / Red Gram", "scientific": "Cajanus cajan", "family": "Fabaceae", "category": "Crop"},
    {"name": "Chickpea / Chana", "scientific": "Cicer arietinum", "family": "Fabaceae", "category": "Crop"},
    {"name": "Green Gram / Moong", "scientific": "Vigna radiata", "family": "Fabaceae", "category": "Crop"},
    {"name": "Black Gram / Urad", "scientific": "Vigna mungo", "family": "Fabaceae", "category": "Crop"},
    {"name": "Onion", "scientific": "Allium cepa", "family": "Amaryllidaceae", "category": "Crop"},
    {"name": "Garlic", "scientific": "Allium sativum", "family": "Amaryllidaceae", "category": "Crop"},
    {"name": "Turmeric", "scientific": "Curcuma longa", "family": "Zingiberaceae", "category": "Crop"},
    {"name": "Ginger", "scientific": "Zingiber officinale", "family": "Zingiberaceae", "category": "Crop"},
    {"name": "Mustard", "scientific": "Brassica juncea", "family": "Brassicaceae", "category": "Crop"},
    {"name": "Sunflower", "scientific": "Helianthus annuus", "family": "Asteraceae", "category": "Crop"},
    {"name": "Sesame / Til", "scientific": "Sesamum indicum", "family": "Pedaliaceae", "category": "Crop"},
    {"name": "Banana", "scientific": "Musa acuminata", "family": "Musaceae", "category": "Crop"},
    {"name": "Mango", "scientific": "Mangifera indica", "family": "Anacardiaceae", "category": "Crop"},
    {"name": "Papaya", "scientific": "Carica papaya", "family": "Caricaceae", "category": "Crop"},
    {"name": "Guava", "scientific": "Psidium guajava", "family": "Myrtaceae", "category": "Crop"},
    {"name": "Pomegranate", "scientific": "Punica granatum", "family": "Lythraceae", "category": "Crop"},
    {"name": "Coconut", "scientific": "Cocos nucifera", "family": "Arecaceae", "category": "Crop"},
    {"name": "Cashew", "scientific": "Anacardium occidentale", "family": "Anacardiaceae", "category": "Crop"},
    {"name": "Cassava", "scientific": "Manihot esculenta", "family": "Euphorbiaceae", "category": "Crop"},

    {"name": "Parthenium / Carrot Grass", "scientific": "Parthenium hysterophorus", "family": "Asteraceae", "category": "Weed"},
    {"name": "Cyperus / Nut Grass", "scientific": "Cyperus rotundus", "family": "Cyperaceae", "category": "Weed"},
    {"name": "Echinochloa / Barnyard Grass", "scientific": "Echinochloa colona", "family": "Poaceae", "category": "Weed"},
    {"name": "Amaranthus viridis", "scientific": "Amaranthus viridis", "family": "Amaranthaceae", "category": "Weed"},
    {"name": "Amaranthus spinosus", "scientific": "Amaranthus spinosus", "family": "Amaranthaceae", "category": "Weed"},
    {"name": "Chenopodium album", "scientific": "Chenopodium album", "family": "Amaranthaceae", "category": "Weed"},
    {"name": "Cynodon dactylon", "scientific": "Cynodon dactylon", "family": "Poaceae", "category": "Weed"},
    {"name": "Trianthema portulacastrum", "scientific": "Trianthema portulacastrum", "family": "Aizoaceae", "category": "Weed"},
    {"name": "Commelina benghalensis", "scientific": "Commelina benghalensis", "family": "Commelinaceae", "category": "Weed"},
    {"name": "Argemone mexicana", "scientific": "Argemone mexicana", "family": "Papaveraceae", "category": "Weed"},
    {"name": "Lantana camara", "scientific": "Lantana camara", "family": "Verbenaceae", "category": "Weed"},
    {"name": "Convolvulus arvensis", "scientific": "Convolvulus arvensis", "family": "Convolvulaceae", "category": "Weed"},
    {"name": "Euphorbia hirta", "scientific": "Euphorbia hirta", "family": "Euphorbiaceae", "category": "Weed"},
    {"name": "Portulaca oleracea", "scientific": "Portulaca oleracea", "family": "Portulacaceae", "category": "Weed"},
    {"name": "Tridax procumbens", "scientific": "Tridax procumbens", "family": "Asteraceae", "category": "Weed"},
    {"name": "Calotropis gigantea", "scientific": "Calotropis gigantea", "family": "Apocynaceae", "category": "Weed"},
    {"name": "Datura stramonium", "scientific": "Datura stramonium", "family": "Solanaceae", "category": "Weed"},
    {"name": "Ageratum conyzoides", "scientific": "Ageratum conyzoides", "family": "Asteraceae", "category": "Weed"},
    {"name": "Chromolaena odorata", "scientific": "Chromolaena odorata", "family": "Asteraceae", "category": "Weed"},
    {"name": "Mimosa pudica", "scientific": "Mimosa pudica", "family": "Fabaceae", "category": "Weed"},

    {"name": "Neem", "scientific": "Azadirachta indica", "family": "Meliaceae", "category": "Medicinal"},
    {"name": "Tulsi / Holy Basil", "scientific": "Ocimum tenuiflorum", "family": "Lamiaceae", "category": "Medicinal"},
    {"name": "Ashwagandha", "scientific": "Withania somnifera", "family": "Solanaceae", "category": "Medicinal"},
    {"name": "Aloe Vera", "scientific": "Aloe vera", "family": "Asphodelaceae", "category": "Medicinal"},
    {"name": "Moringa / Drumstick", "scientific": "Moringa oleifera", "family": "Moringaceae", "category": "Medicinal"},
    {"name": "Giloy / Guduchi", "scientific": "Tinospora cordifolia", "family": "Menispermaceae", "category": "Medicinal"},
    {"name": "Brahmi", "scientific": "Bacopa monnieri", "family": "Plantaginaceae", "category": "Medicinal"},
    {"name": "Amla / Indian Gooseberry", "scientific": "Phyllanthus emblica", "family": "Phyllanthaceae", "category": "Medicinal"},
    {"name": "Curry Leaf", "scientific": "Murraya koenigii", "family": "Rutaceae", "category": "Medicinal"},
    {"name": "Periwinkle / Sadabahar", "scientific": "Catharanthus roseus", "family": "Apocynaceae", "category": "Medicinal"},

    {"name": "Teak", "scientific": "Tectona grandis", "family": "Lamiaceae", "category": "Tree"},
    {"name": "Eucalyptus", "scientific": "Eucalyptus tereticornis", "family": "Myrtaceae", "category": "Tree"},
    {"name": "Subabul", "scientific": "Leucaena leucocephala", "family": "Fabaceae", "category": "Tree"},
    {"name": "Pongamia / Karanj", "scientific": "Pongamia pinnata", "family": "Fabaceae", "category": "Tree"},
    {"name": "Tamarind", "scientific": "Tamarindus indica", "family": "Fabaceae", "category": "Tree"},
    {"name": "Banyan", "scientific": "Ficus benghalensis", "family": "Moraceae", "category": "Tree"},
    {"name": "Peepal", "scientific": "Ficus religiosa", "family": "Moraceae", "category": "Tree"},
    {"name": "Jamun", "scientific": "Syzygium cumini", "family": "Myrtaceae", "category": "Tree"},
    {"name": "Jackfruit", "scientific": "Artocarpus heterophyllus", "family": "Moraceae", "category": "Tree"},
    {"name": "Babool", "scientific": "Vachellia nilotica", "family": "Fabaceae", "category": "Tree"},
    {"name": "Gulmohar", "scientific": "Delonix regia", "family": "Fabaceae", "category": "Tree"},
]

EXTRA_AGRO_BRANDS = [
    {"brand": "Roundup Glyphosate", "active": "Glyphosate 41% SL", "manufacturer": "Bayer", "type": "Herbicide"},
    {"brand": "Gramoxone Paraquat", "active": "Paraquat Dichloride 24% SL", "manufacturer": "Syngenta", "type": "Herbicide"},
    {"brand": "Nominee Gold", "active": "Bispyribac Sodium 10% SC", "manufacturer": "PI Industries", "type": "Herbicide"},
    {"brand": "Stomp Extra", "active": "Pendimethalin 38.7% CS", "manufacturer": "BASF", "type": "Herbicide"},
    {"brand": "Weedmar 2,4-D", "active": "2,4-D Amine Salt 58% SL", "manufacturer": "Dhanuka", "type": "Herbicide"},
    {"brand": "Targa Super", "active": "Quizalofop Ethyl 5% EC", "manufacturer": "Dhanuka", "type": "Herbicide"},
    {"brand": "Pursuit Herbicide", "active": "Imazethapyr 10% SL", "manufacturer": "BASF", "type": "Herbicide"},
    {"brand": "Sencor Metribuzin", "active": "Metribuzin 70% WP", "manufacturer": "Bayer", "type": "Herbicide"},
    {"brand": "Tilt 25 EC", "active": "Propiconazole 25% EC", "manufacturer": "Syngenta", "type": "Fungicide"},
    {"brand": "Folicur Tebuconazole", "active": "Tebuconazole 25.9% EC", "manufacturer": "Bayer", "type": "Fungicide"},
    {"brand": "Beam Tricyclazole", "active": "Tricyclazole 75% WP", "manufacturer": "Corteva", "type": "Fungicide"},
    {"brand": "Sectin Fenamidone", "active": "Fenamidone 10% + Mancozeb 50% WG", "manufacturer": "Bayer", "type": "Fungicide"},
    {"brand": "Equation Pro", "active": "Famoxadone 16.6% + Cymoxanil 22.1% SC", "manufacturer": "Corteva", "type": "Fungicide"},
    {"brand": "Curzate M8", "active": "Cymoxanil 8% + Mancozeb 64% WP", "manufacturer": "Corteva", "type": "Fungicide"},
    {"brand": "Cabrio Top", "active": "Metiram 55% + Pyraclostrobin 5% WG", "manufacturer": "BASF", "type": "Fungicide"},
    {"brand": "Opera Fungicide", "active": "Pyraclostrobin 13.3% + Epoxiconazole 5% SE", "manufacturer": "BASF", "type": "Fungicide"},
    {"brand": "Ampligo Insecticide", "active": "Chlorantraniliprole 9.3% + Lambda-cyhalothrin 4.6% ZC", "manufacturer": "Syngenta", "type": "Insecticide"},
    {"brand": "Delegate Spinetoram", "active": "Spinetoram 11.7% SC", "manufacturer": "Corteva", "type": "Insecticide"},
    {"brand": "Oberon Spiromesifen", "active": "Spiromesifen 22.9% SC", "manufacturer": "Bayer", "type": "Insecticide"},
    {"brand": "Ulala Flonicamid", "active": "Flonicamid 50% WG", "manufacturer": "UPL", "type": "Insecticide"},
    {"brand": "Chess Pymetrozine", "active": "Pymetrozine 50% WG", "manufacturer": "Syngenta", "type": "Insecticide"},
    {"brand": "Solomon Bayer", "active": "Beta-Cyfluthrin 8.49% + Imidacloprid 19.81% OD", "manufacturer": "Bayer", "type": "Insecticide"},
    {"brand": "Oshin Dinotefuran", "active": "Dinotefuran 20% SG", "manufacturer": "PI Industries", "type": "Insecticide"},
    {"brand": "Vertimec Abamectin", "active": "Abamectin 1.9% EC", "manufacturer": "Syngenta", "type": "Insecticide"},
    {"brand": "Monocil Monocrotophos", "active": "Monocrotophos 36% SL", "manufacturer": "Insecticides India", "type": "Insecticide"},
    {"brand": "Rogor Dimethoate", "active": "Dimethoate 30% EC", "manufacturer": "FMC", "type": "Insecticide"},
    {"brand": "IFFCO Sagarika", "active": "Seaweed Extract 28%", "manufacturer": "IFFCO", "type": "Biostimulant"},
    {"brand": "Biovita Liquid", "active": "Ascophyllum nodosum Seaweed", "manufacturer": "PI Industries", "type": "Biostimulant"},
    {"brand": "Isabion Syngenta", "active": "Amino Acids & Peptides", "manufacturer": "Syngenta", "type": "Biostimulant"},
    {"brand": "Coromandel Gromor DAP", "active": "18-46-0 NPK", "manufacturer": "Coromandel", "type": "Fertilizer"},
]


def load_agro_specs() -> List[Dict[str, Any]]:
    catalog_path = os.path.join(BASE_DIR, "datasets", "agrochemical_dataset_catalog.json")
    specs: List[Dict[str, Any]] = []
    seen_brands = set()
    if os.path.exists(catalog_path):
        with open(catalog_path, "r", encoding="utf-8") as f:
            catalog = json.load(f)
        for item in catalog:
            brand = item.get("brand_name") or item.get("product_id")
            seen_brands.add(brand.lower())
            company = item.get("company", "")
            category = (item.get("category") or "Agrochemical").title()
            specs.append({
                "product_id": item.get("product_id"),
                "brand": brand,
                "active": item.get("active_ingredients", ""),
                "manufacturer": company,
                "type": category,
                "query": f"{company} {brand} {category} bottle packet packaging",
                "alt_query": f"{brand} {item.get('active_ingredients', '')} 100ml 250ml 500g pack",
            })
    for ex in EXTRA_AGRO_BRANDS:
        if ex["brand"].lower() not in seen_brands:
            specs.append({
                "product_id": None,
                "brand": ex["brand"],
                "active": ex["active"],
                "manufacturer": ex["manufacturer"],
                "type": ex["type"],
                "query": f"{ex['manufacturer']} {ex['brand']} {ex['type']} bottle packet",
                "alt_query": f"{ex['brand']} {ex['active']} agriculture pesticide",
            })
    return specs


def fetch_wikimedia_images(query: str, limit: int = 50, offset: int = 0) -> List[str]:
    urls: List[str] = []
    try:
        resp = requests.get(
            "https://commons.wikimedia.org/w/api.php",
            params={
                "action": "query",
                "generator": "search",
                "gsrsearch": query,
                "gsrnamespace": 6,
                "gsrlimit": min(50, limit),
                "gsroffset": offset,
                "prop": "imageinfo",
                "iiprop": "url|mime|size",
                "iiurlwidth": 640,
                "format": "json",
            },
            headers=HEADERS,
            timeout=(3, 6),
        )
        if resp.status_code == 200:
            pages = (resp.json().get("query") or {}).get("pages", {})
            for page in pages.values():
                info_list = page.get("imageinfo") or []
                if not info_list:
                    continue
                info = info_list[0]
                mime = (info.get("mime") or "").lower()
                if "jpeg" not in mime and "png" not in mime and "webp" not in mime:
                    continue
                u = info.get("thumburl") or info.get("url")
                if u:
                    urls.append(u)
    except Exception:
        pass
    return urls


def fetch_inat_images(taxon_or_q: str, pages: int = 2, per_page: int = 100) -> List[str]:
    urls: List[str] = []
    for page in range(1, pages + 1):
        try:
            resp = requests.get(
                "https://api.inaturalist.org/v1/observations",
                params={
                    "q": taxon_or_q,
                    "photos": "true",
                    "per_page": min(100, per_page),
                    "page": page,
                    "order": "desc",
                    "order_by": "votes",
                },
                headers=HEADERS,
                timeout=(3, 7),
            )
            if resp.status_code != 200:
                break
            results = resp.json().get("results", [])
            if not results:
                break
            for obs in results:
                for ph in obs.get("photos", [])[:2]:
                    u = ph.get("url") or ""
                    if u:
                        urls.append(u.replace("square.", "medium.").replace("thumb.", "medium."))
        except Exception:
            break
    return urls


def fetch_gbif_images(query: str, limit: int = 150) -> List[str]:
    urls: List[str] = []
    try:
        resp = requests.get(
            "https://api.gbif.org/v1/occurrence/search",
            params={
                "q": query,
                "mediaType": "StillImage",
                "limit": min(300, limit),
            },
            headers=HEADERS,
            timeout=(4, 8),
        )
        if resp.status_code == 200:
            for rec in resp.json().get("results", []):
                for med in rec.get("media", [])[:1]:
                    if str(med.get("type", "")).lower() == "stillimage":
                        u = med.get("identifier")
                        if u and u.startswith("http"):
                            urls.append(u)
    except Exception:
        pass
    return urls


def fetch_tavily_images(query: str, limit: int = 15) -> List[str]:
    api_key = getattr(settings, "TAVILY_API_KEY", None)
    if not api_key:
        return []
    try:
        resp = requests.post(
            "https://api.tavily.com/search",
            json={
                "api_key": api_key,
                "query": query,
                "include_images": True,
                "max_results": min(15, limit),
            },
            timeout=(3, 7),
        )
        if resp.status_code == 200:
            imgs = resp.json().get("images", [])
            return [u if isinstance(u, str) else u.get("url", "") for u in imgs if u]
    except Exception:
        pass
    return []


def download_and_validate(url: str, require_plant: bool = False, min_dim: int = 150) -> Optional[Dict[str, Any]]:
    if not url or not url.startswith("http"):
        return None
    try:
        with requests.get(url, headers=HEADERS, timeout=(3, 5), stream=True) as resp:
            if resp.status_code != 200:
                return None
            chunks = []
            total_bytes = 0
            for chunk in resp.iter_content(chunk_size=32768):
                if not chunk:
                    continue
                chunks.append(chunk)
                total_bytes += len(chunk)
                if total_bytes > 4 * 1024 * 1024:
                    return None
            raw_in = b"".join(chunks)
            if len(raw_in) < 2000:
                return None

        img = Image.open(io.BytesIO(raw_in)).convert("RGB")
        if img.width < min_dim or img.height < min_dim:
            return None
        if max(img.width, img.height) > 800:
            img.thumbnail((800, 800), Image.Resampling.LANCZOS)

        if require_plant:
            if not is_plant_image(img):
                return None

        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=88)
        raw = buf.getvalue()
        md5 = hashlib.md5(raw).hexdigest()
        return {
            "bytes": raw,
            "md5": md5,
            "width": img.width,
            "height": img.height,
        }
    except Exception:
        return None


def collect_urls_for_spec(spec: Dict[str, Any], module: str, use_tavily: bool = True) -> List[Dict[str, str]]:
    candidates: List[Dict[str, str]] = []
    if module == "disease":
        for u in fetch_wikimedia_images(spec["query"], limit=50, offset=0):
            candidates.append({"url": u, "download_api": "Wikimedia Commons"})
        for u in fetch_inat_images(spec.get("inat_q") or spec["scientific"], pages=2, per_page=100):
            candidates.append({"url": u, "download_api": "iNaturalist"})
        for u in fetch_gbif_images(spec.get("inat_q") or spec["scientific"], limit=100):
            candidates.append({"url": u, "download_api": "GBIF"})
    elif module == "plant":
        for u in fetch_inat_images(spec["scientific"], pages=2, per_page=100):
            candidates.append({"url": u, "download_api": "iNaturalist"})
        for u in fetch_gbif_images(spec["scientific"], limit=100):
            candidates.append({"url": u, "download_api": "GBIF"})
        for u in fetch_wikimedia_images(spec["scientific"], limit=40, offset=0):
            candidates.append({"url": u, "download_api": "Wikimedia Commons"})
    else:
        if use_tavily:
            for u in fetch_tavily_images(spec["query"], limit=15):
                candidates.append({"url": u, "download_api": "Tavily"})
            for u in fetch_tavily_images(spec["alt_query"], limit=15):
                candidates.append({"url": u, "download_api": "Tavily"})
        for u in fetch_wikimedia_images(f"{spec['brand']} {spec['type']}", limit=25, offset=0):
            candidates.append({"url": u, "download_api": "Wikimedia Commons"})
    return candidates


def save_manifest_checkpoint(all_by_mod: Dict[str, List[Dict[str, Any]]]):
    combined = all_by_mod["disease"] + all_by_mod["plant"] + all_by_mod["agrochemical"]
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(combined, f, indent=2, ensure_ascii=False)


def harvest_module(
    specs: List[Dict[str, Any]],
    dest_dir: str,
    module: str,
    target_total: int,
    seen_hashes: set,
    all_by_mod: Dict[str, List[Dict[str, Any]]],
    require_plant: bool,
) -> List[Dict[str, Any]]:
    records = all_by_mod[module]
    if len(records) >= target_total:
        return records[:target_total]

    print(f"\n[{module.upper()}] Currently {len(records)}/{target_total}. Gathering URLs across {len(specs)} queries...", flush=True)

    spec_candidates: List[tuple] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        future_map = {pool.submit(collect_urls_for_spec, spec, module, True): spec for spec in specs}
        for fut in as_completed(future_map):
            spec = future_map[fut]
            try:
                cands = fut.result()
            except Exception:
                cands = []
            spec_candidates.append((spec, cands))

    total_cands = sum(len(c) for _, c in spec_candidates)
    print(f"[{module.upper()}] Collected {total_cands} candidate URLs. Downloading & filtering...", flush=True)

    queues = [list(cands) for _, cands in spec_candidates]
    specs_list = [spec for spec, _ in spec_candidates]
    tasks = []
    max_len = max((len(q) for q in queues), default=0)
    for idx in range(max_len):
        for s_idx, q in enumerate(queues):
            if idx < len(q):
                tasks.append((specs_list[s_idx], q[idx]))

    seen_urls = {r.get("original_url") for r in records if r.get("original_url")}

    def _try_save(spec: Dict[str, Any], cand: Dict[str, str]) -> Optional[Dict[str, Any]]:
        res = download_and_validate(cand["url"], require_plant=require_plant)
        if not res:
            return None
        return {"spec": spec, "cand": cand, "data": res}

    cursor = 0
    batch_size = 80
    last_save_len = len(records)
    while len(records) < target_total and cursor < len(tasks):
        batch = []
        while cursor < len(tasks) and len(batch) < batch_size:
            sp, cnd = tasks[cursor]
            cursor += 1
            if cnd["url"] in seen_urls:
                continue
            seen_urls.add(cnd["url"])
            batch.append((sp, cnd))

        if not batch:
            continue

        with ThreadPoolExecutor(max_workers=20) as dl_pool:
            futs = [dl_pool.submit(_try_save, sp, cnd) for sp, cnd in batch]
            for fut in as_completed(futs):
                if len(records) >= target_total:
                    break
                try:
                    item = fut.result(timeout=12)
                except Exception:
                    continue
                if not item:
                    continue
                md5 = item["data"]["md5"]
                if md5 in seen_hashes:
                    continue
                seen_hashes.add(md5)
                img_id = str(uuid.uuid4())
                filename = f"{img_id}.jpg"
                out_path = os.path.join(dest_dir, filename)
                with open(out_path, "wb") as f:
                    f.write(item["data"]["bytes"])

                spec = item["spec"]
                rel_sub = os.path.basename(dest_dir)
                rec: Dict[str, Any] = {
                    "id": img_id,
                    "filename": filename,
                    "relative_path": f"test_data/images/{rel_sub}/{filename}",
                    "module": module,
                    "md5": md5,
                    "width": item["data"]["width"],
                    "height": item["data"]["height"],
                    "download_api": item["cand"]["download_api"],
                    "original_url": item["cand"]["url"],
                }
                if module == "disease":
                    rec.update({
                        "crop": spec["crop"],
                        "disease": spec["disease"],
                        "scientific_name": spec["scientific"],
                        "authority_source": spec["source"],
                    })
                elif module == "plant":
                    rec.update({
                        "plant_name": spec["name"],
                        "scientific_name": spec["scientific"],
                        "family": spec["family"],
                        "category": spec["category"],
                        "authority_source": "iNaturalist / GBIF / Wikimedia",
                    })
                else:
                    rec.update({
                        "product_id": spec.get("product_id"),
                        "brand": spec["brand"],
                        "active_ingredients": spec["active"],
                        "manufacturer": spec["manufacturer"],
                        "product_type": spec["type"],
                        "authority_source": "CIBRC Registered Products Catalog",
                    })
                records.append(rec)

        if len(records) - last_save_len >= 120 or len(records) >= target_total or cursor >= len(tasks):
            save_manifest_checkpoint(all_by_mod)
            last_save_len = len(records)
            print(f"  [{module}] Progress: {len(records)} / {target_total} (urls {cursor}/{len(tasks)})", flush=True)

    return records


def main():
    t0 = time.time()
    print("=" * 72, flush=True)
    print("AgriShield 17,200-Image Test Dataset Downloader (test_data/)", flush=True)
    print("=" * 72, flush=True)

    existing: List[Dict[str, Any]] = []
    if os.path.exists(MANIFEST_PATH):
        try:
            with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
                existing = json.load(f)
        except Exception:
            existing = []

    seen_hashes = {r.get("md5") for r in existing if r.get("md5")}
    all_by_mod = {
        "disease": [r for r in existing if r.get("module") == "disease" and os.path.exists(os.path.join(BASE_DIR, r["relative_path"]))],
        "plant": [r for r in existing if r.get("module") == "plant" and os.path.exists(os.path.join(BASE_DIR, r["relative_path"]))],
        "agrochemical": [r for r in existing if r.get("module") == "agrochemical" and os.path.exists(os.path.join(BASE_DIR, r["relative_path"]))],
    }

    harvest_module(DISEASE_SPECS, DISEASE_DIR, "disease", TARGETS["disease"], seen_hashes, all_by_mod, require_plant=True)
    harvest_module(PLANT_SPECS, PLANT_DIR, "plant", TARGETS["plant"], seen_hashes, all_by_mod, require_plant=True)
    agro_specs = load_agro_specs()
    harvest_module(agro_specs, AGRO_DIR, "agrochemical", TARGETS["agrochemical"], seen_hashes, all_by_mod, require_plant=False)

    save_manifest_checkpoint(all_by_mod)
    all_records = all_by_mod["disease"] + all_by_mod["plant"] + all_by_mod["agrochemical"]

    summary = {
        "created_at": time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime()),
        "total_images": len(all_records),
        "unique_md5_count": len({r["md5"] for r in all_records}),
        "targets": TARGETS,
        "actual_counts": {
            "disease_diagnosis": len(all_by_mod["disease"]),
            "plant_identification": len(all_by_mod["plant"]),
            "agrochemical_scanner": len(all_by_mod["agrochemical"]),
        },
        "elapsed_seconds": round(time.time() - t0, 1),
    }
    with open(SUMMARY_PATH, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print("\n" + "=" * 72, flush=True)
    print(f"Harvest Complete in {summary['elapsed_seconds']}s -> Total: {len(all_records)} images", flush=True)
    print(f"  Disease Diagnosis:     {len(all_by_mod['disease'])} / {TARGETS['disease']}", flush=True)
    print(f"  Plant Identification:  {len(all_by_mod['plant'])} / {TARGETS['plant']}", flush=True)
    print(f"  Agrochemical Scanner:  {len(all_by_mod['agrochemical'])} / {TARGETS['agrochemical']}", flush=True)
    print("=" * 72, flush=True)


if __name__ == "__main__":
    main()
