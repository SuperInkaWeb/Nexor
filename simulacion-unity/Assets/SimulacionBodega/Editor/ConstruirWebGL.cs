using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace SimulacionBodega.Herramientas
{
    /// <summary>
    /// Menú «Simulación bodega»: crea la escena y construye la versión WebGL que usa
    /// la página /simulacion del Centro de Control (centro-control/public/unity/Build).
    /// </summary>
    public static class ConstruirWebGL
    {
        const string Escena = "Assets/SimulacionBodega/Escenas/Bodega.unity";
        const string NombreBuild = "simulacion"; // la página carga /unity/Build/simulacion.*

        [MenuItem("Simulación bodega/1. Crear escena de la bodega")]
        public static void CrearEscena()
        {
            if (!File.Exists(Escena))
            {
                Directory.CreateDirectory(Path.GetDirectoryName(Escena));
                var esc = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
                EditorSceneManager.SaveScene(esc, Escena);
            }
            else
            {
                EditorSceneManager.OpenScene(Escena);
            }
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(Escena, true) };
            CrearMaterialVidrio();
            Debug.Log("[Simulación] Escena lista: " + Escena + ". Dale Play: la bodega se arma sola.");
        }

        /// <summary>
        /// Guarda un material transparente en Resources para que el build incluya las variantes
        /// del shader que usan el vidrio de los cuartos fríos y las marcas de posiciones libres.
        /// </summary>
        static void CrearMaterialVidrio()
        {
            const string ruta = "Assets/SimulacionBodega/Resources/SimVidrio.mat";
            if (File.Exists(ruta)) return;
            Directory.CreateDirectory(Path.GetDirectoryName(ruta));
            var tmp = GameObject.CreatePrimitive(PrimitiveType.Cube);
            var mat = new Material(tmp.GetComponent<Renderer>().sharedMaterial);
            Object.DestroyImmediate(tmp);
            SimulacionBodega.Paleta.HacerTransparente(mat);
            AssetDatabase.CreateAsset(mat, ruta);
            AssetDatabase.SaveAssets();
        }

        [MenuItem("Simulación bodega/2. Construir WebGL para el Centro de Control")]
        public static void Construir()
        {
            CrearEscena();

            // Si el proyecto está dentro del repositorio (simulacion-unity/), la carpeta es ../centro-control/public
            string sugerida = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "centro-control", "public"));
            // Git no guarda carpetas vacías: si existe centro-control pero no public, se crea
            if (!Directory.Exists(sugerida) && Directory.Exists(Path.GetDirectoryName(sugerida)))
                Directory.CreateDirectory(sugerida);
            string publico = Directory.Exists(sugerida) &&
                             EditorUtility.DisplayDialog("Simulación bodega", "Se copiará el build a:\n" + sugerida, "Usar esta carpeta", "Elegir otra")
                ? sugerida
                : EditorUtility.OpenFolderPanel("Carpeta public del Centro de Control (centro-control/public)", "", "public");
            if (string.IsNullOrEmpty(publico)) return;

            if (EditorUserBuildSettings.activeBuildTarget != BuildTarget.WebGL &&
                !EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.WebGL, BuildTarget.WebGL))
            {
                EditorUtility.DisplayDialog("Simulación bodega", "No se pudo cambiar a WebGL. Instala el módulo «WebGL Build Support» en Unity Hub.", "Cerrar");
                return;
            }

            // Sin compresión: Vercel ya comprime los archivos estáticos y así no hay que
            // configurar encabezados Content-Encoding.
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
            PlayerSettings.WebGL.decompressionFallback = false;
            PlayerSettings.runInBackground = true;
            PlayerSettings.productName = "Simulación bodega";
            PlayerSettings.companyName = "Centro de Control Bodega";

            string salida = Path.Combine(Path.GetTempPath(), "SimulacionBodegaWebGL", NombreBuild);
            if (Directory.Exists(salida)) Directory.Delete(salida, true);

            var opciones = new BuildPlayerOptions
            {
                scenes = new[] { Escena },
                locationPathName = salida,
                target = BuildTarget.WebGL,
                options = BuildOptions.None,
            };
            var reporte = BuildPipeline.BuildPlayer(opciones);
            if (reporte.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
            {
                EditorUtility.DisplayDialog("Simulación bodega", "La compilación WebGL falló. Revisa la consola.", "Cerrar");
                return;
            }

            string destino = Path.Combine(publico, "unity", "Build");
            if (Directory.Exists(destino)) Directory.Delete(destino, true);
            Directory.CreateDirectory(destino);
            foreach (var archivo in Directory.GetFiles(Path.Combine(salida, "Build")))
                File.Copy(archivo, Path.Combine(destino, Path.GetFileName(archivo)), true);

            EditorUtility.RevealInFinder(destino);
            EditorUtility.DisplayDialog("Simulación bodega",
                "Listo. Los archivos quedaron en:\n" + destino +
                "\n\nSúbelos al repositorio (git add centro-control/public/unity) y la página /simulacion los cargará.", "Cerrar");
        }
    }
}
