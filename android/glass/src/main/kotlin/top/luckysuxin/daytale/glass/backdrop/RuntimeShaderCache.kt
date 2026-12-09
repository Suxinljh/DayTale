package top.luckysuxin.daytale.glass.backdrop

sealed interface RuntimeShaderCache {

    fun obtainRuntimeShader(key: String, string: String): RuntimeShader
}

internal class RuntimeShaderCacheImpl : RuntimeShaderCache {

    private val runtimeShaders = mutableMapOf<String, RuntimeShader>()

    override fun obtainRuntimeShader(key: String, string: String): RuntimeShader {
        // AGSL needs API 33; every caller is already behind this check, but lint
        // needs it on the path to the framework constructor.
        if (!isRuntimeShaderSupported()) {
            error("RuntimeShader requires API 33")
        }
        return runtimeShaders.getOrPut(key) { RuntimeShader(string) }
    }

    fun clear() {
        runtimeShaders.clear()
    }
}
